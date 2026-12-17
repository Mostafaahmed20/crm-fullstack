import { Router, Response } from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import { CARD_STATUSES, Card } from "../models/Card.js";
import { Order } from "../models/Order.js";
import { isSaleFinanciallyClosed } from "../lib/accountingReadiness.js";
import {
  cardPaymentStatusFromOrder,
  getAttemptedRemovedCardMoneyFields,
  getChangedDerivedCardFields,
} from "../lib/cardDerivedFields.js";
import { cardSaleSummary } from "../lib/cardSaleSummary.js";
import {
  CARD_READ_ONLY_MESSAGE,
  canEditCard,
  canManageCardAccess,
  cardAccessPayload,
} from "../lib/cardAccess.js";
import { syncCardState } from "../lib/cardState.js";
import { List } from "../models/List.js";
import { Notification } from "../models/Notification.js";
import { User } from "../models/User.js";
import { Board } from "../models/Board.js";
import { authMiddleware, requireVerifiedEmail } from "../middleware/auth.js";
import { boardAuth, BoardAuthRequest } from "../middleware/boardAuth.js";
import { getSocketInstance } from "../socket.js";
import { recordActivity } from "../lib/activity.js";
import { writeAuditEvent } from "../lib/audit.js";
import { emitNotifications } from "../lib/notify.js";
import { ensureCardSla, deriveSlaStatus, computeSlaDue } from "../lib/sla.js";
import { UPLOADS_DIR } from "../lib/uploads.js";
import {
  deleteCloudinaryAttachment,
  isCloudinaryConfigured,
  safeUnlink,
  uploadAttachmentToCloudinary,
} from "../lib/cloudinary.js";

// Ensure uploads directory exists
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const uniqueName = `${Date.now()}-${Math.round(Math.random() * 1e9)}${path.extname(file.originalname)}`;
    cb(null, uniqueName);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
});

const router = Router({ mergeParams: true });

router.use(authMiddleware, requireVerifiedEmail);

const TERMINAL_CARD_STATUSES = new Set(["Completed", "Cancelled", "Closed"]);

function canTransitionCardStatus(currentStatus: string, nextStatus: string): boolean {
  if (currentStatus === nextStatus) return true;
  if (TERMINAL_CARD_STATUSES.has(currentStatus)) return false;
  // Allow direct cancellation from any non-terminal status.
  if (nextStatus === "Cancelled") return true;
  return CARD_STATUSES.includes(nextStatus as (typeof CARD_STATUSES)[number]);
}

function readEffectiveString(
  updateData: Record<string, unknown>,
  key: string,
  fallback: unknown
): string {
  if (typeof updateData[key] === "string") return String(updateData[key]).trim();
  return String(fallback || "").trim();
}

function validateStatusRequirements(
  nextStatus: string,
  updateData: Record<string, unknown>,
  existingCard: any,
  salePaymentStatus: string
): string | null {
  const supplierConf = readEffectiveString(
    updateData,
    "supplierConfirmationNumber",
    existingCard.supplierConfirmationNumber
  );
  const hotelConf = readEffectiveString(
    updateData,
    "hotelConfirmationNumber",
    existingCard.hotelConfirmationNumber
  );
  const voucher = readEffectiveString(updateData, "voucherNumber", existingCard.voucherNumber);

  if ((nextStatus === "Confirmed" || nextStatus === "Reconfirmed") && !supplierConf) {
    return "Supplier confirmation number is required before confirming the booking";
  }
  if (nextStatus === "In-house" && !hotelConf) {
    return "Hotel confirmation number is required before moving to In-house";
  }
  if (nextStatus === "Completed") {
    if (!voucher) return "Voucher number is required before completing the case";
    // The sale decides whether the money is in. A case with no sale has no money to settle.
    if (salePaymentStatus && salePaymentStatus !== "paid") {
      return "The sale is not fully paid yet; collect it before completing the case";
    }
  }
  return null;
}

/** A case everyone can read, but only its owner, the people they add, and an admin may change. */
function denyReadOnly(res: Response) {
  return res.status(403).json({ message: CARD_READ_ONLY_MESSAGE, code: "CARD_READ_ONLY" });
}

function actorOf(req: BoardAuthRequest) {
  return { id: String(req.userId || ""), role: req.user?.role };
}

function mayEditCard(req: BoardAuthRequest, card: any): boolean {
  return canEditCard(card, actorOf(req));
}

function escapeRegExp(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function shouldAutoGenerateCaseRef(source?: string): boolean {
  const normalized = String(source || "").toLowerCase().replace(/\s+/g, "");
  return (
    normalized === "email" ||
    normalized === "whatsapp" ||
    normalized === "whatsup" ||
    normalized === "wa"
  );
}

async function generateCaseReference(): Promise<string> {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const prefix = `REQ-${datePart}`;
  const regex = new RegExp(`^${escapeRegExp(prefix)}-\\d{4}$`);

  const existing = await Card.countDocuments({
    bookingRef: { $regex: regex },
  });
  const nextSerial = String(existing + 1).padStart(4, "0");
  return `${prefix}-${nextSerial}`;
}

// POST /api/boards/:boardId/lists/:listId/cards - Create a card
// Anyone signed in may open a case on a board they can see; the person who opens it owns it, so the
// edit rules stay the same as everywhere else (owner, the people they add, an admin).
router.post("/", boardAuth(), async (req: BoardAuthRequest, res: Response) => {
  try {
    const listId = req.params.listId as string;
    const boardId = req.params.boardId as string;
    const {
      title, description, bookingRef, agencyName, hotelName, source, type,
      customerPhone, customerEmail,
      checkInDate, checkOutDate, arrivalDate, destination, travelerCount, travelServices,
      salesStage, qualificationStatus, leadNeed, leadBudget, travelDates, lossReason,
      followUpAt, followUpChannel, followUpNote, followUpCompleted,
    } = req.body;

    if (!title) {
      return res.status(400).json({ message: "Title is required" });
    }

    const position = await Card.countDocuments({ list: listId });
    const creator = await User.findById(req.userId);

    let nextBookingRef = String(bookingRef || "").trim();
    const nextSource = String(source || "Chat").trim();
    if (!nextBookingRef && shouldAutoGenerateCaseRef(nextSource)) {
      nextBookingRef = await generateCaseReference();
      req.log?.info(
        { event: "case.ref.generated", boardId, listId, bookingRef: nextBookingRef, source: nextSource },
        "Auto-generated case reference"
      );
    }

    const card = new Card({
      title,
      subject: title,
      requester: String(req.body?.requester || "").trim() || creator?.username || creator?.email || "",
      customerPhone: String(customerPhone || "").trim(),
      customerEmail: String(customerEmail || "").trim().toLowerCase(),
      bookingRef: nextBookingRef,
      agencyName: agencyName || "",
      destination: String(destination || "").trim(),
      travelerCount: Number.isFinite(Number(travelerCount)) ? Math.max(0, Number(travelerCount)) : 0,
      travelServices: Array.isArray(travelServices)
        ? travelServices.filter((service) => ["Flight", "Hotel", "Tour", "Transfer", "Other"].includes(service))
        : [],
      hotelName: hotelName || "",
      type: type || "Travel request",
      checkInDate: checkInDate || undefined,
      checkOutDate: checkOutDate || undefined,
      arrivalDate: arrivalDate || checkInDate || undefined,
      status: "New",
      source: nextSource,
      salesStage: salesStage || "New",
      qualificationStatus: qualificationStatus || "Unqualified",
      leadNeed: String(leadNeed || "").trim(),
      leadBudget: Number.isFinite(Number(leadBudget)) ? Math.max(0, Number(leadBudget)) : 0,
      travelDates: String(travelDates || "").trim(),
      lossReason: String(lossReason || "").trim(),
      followUpAt: followUpAt || undefined,
      followUpChannel: followUpChannel || "WhatsApp",
      followUpNote: String(followUpNote || "").trim(),
      followUpCompleted: Boolean(followUpCompleted),
      // Accounting state belongs to the sale, not to the case. A new case always starts at
      // "Not ready" and the handoff writes it; anything sent here is ignored on purpose.
      accountingStatus: "Not ready",
      accountingReference: "",
      accountingNotes: "",
      description: description || "",
      list: listId,
      creator: req.userId,
      position,
      slaType: req.body.slaType || "first_response",
      slaStartedAt: new Date(),
      slaDueAt: null,
      slaStatus: "Open",
    });

    await ensureCardSla(card);
    await card.save();
    await card.populate("creator", "username email");
    await card.populate("agent", "username email");
    await card.populate("members", "username email");
    await card.populate("comments.author", "username email");

    // Emit real-time update
    try {
      const io = getSocketInstance();
      io.to(`board:${boardId}`).emit("card:created", { card, listId, userId: req.userId });
      console.log(`🔄 Broadcasted card creation to board:${boardId}`);
    } catch (socketError) {
      console.error("Socket broadcast error:", socketError);
    }

    await recordActivity({
      boardId,
      actorId: req.userId as string,
      type: "card_created",
      message: `Created card "${card.title}"`,
      listId: listId,
      cardId: card._id.toString(),
      notifyMembers: true,
    });
    await writeAuditEvent({
      req,
      action: "card.created",
      message: `Created card "${card.title}"`,
      category: "card",
      channel: "cards",
      board: { id: boardId, title: req.board?.title },
      list: { id: listId },
      card: { id: card._id, title: card.title },
      target: { id: card._id, type: "card", label: card.title },
      meta: {
        status: card.status,
        source: card.source,
      },
    });

    res.status(201).json(card);
  } catch (error) {
    console.error("Create card error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

// GET /api/boards/:boardId/lists/:listId/cards/:cardId - Get card by ID
router.get("/:cardId", boardAuth(), async (req: BoardAuthRequest, res: Response) => {
  try {
    const card = await Card.findById(req.params.cardId)
      .populate("creator", "username email")
      .populate("agent", "username email")
      .populate("members", "username email")
      .populate("comments.author", "username email");

    if (!card) {
      return res.status(404).json({ message: "Card not found" });
    }

    res.json({
      ...card.toObject(),
      sale: await cardSaleSummary(card),
      access: cardAccessPayload(card, actorOf(req)),
    });
  } catch (error) {
    console.error("Get card error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

/**
 * Give or take away one person's right to edit this case.
 *
 * Only the owner (or an admin) decides, and the change is audited both ways: a case that silently
 * gained an editor is as bad as one that silently lost one.
 */
// Card-level rights come from the case, not from the board: a person the owner adds may edit it
// even when the board never listed them. canEditCard / canManageCardAccess below decide.
router.put("/:cardId/editors", boardAuth(), async (req: BoardAuthRequest, res: Response) => {
  try {
    const card = await Card.findById(req.params.cardId);
    if (!card) return res.status(404).json({ message: "Card not found" });

    if (!canManageCardAccess(card, actorOf(req))) {
      return res.status(403).json({
        message: "Only the case owner can change who may edit it.",
        code: "CARD_ACCESS_MANAGER_ONLY",
      });
    }

    const userId = String(req.body?.userId || "").trim();
    const action = String(req.body?.action || "add").trim().toLowerCase();
    if (!userId || !["add", "remove"].includes(action)) {
      return res.status(400).json({ message: "userId and action (add or remove) are required" });
    }
    if (action === "remove" && (String(card.creator || "") === userId || String(card.agent || "") === userId)) {
      return res.status(400).json({
        message: "The case owner always keeps edit rights. Move the case to someone else first.",
        code: "CARD_ACCESS_OWNER",
      });
    }

    const target = await User.findById(userId).select("username email");
    if (!target) return res.status(404).json({ message: "User not found" });

    const existing = (card.editors || []).find((entry: any) => String(entry.user) === userId);
    if (action === "add" && !existing) {
      card.editors = [...(card.editors || []), { user: target._id, grantedBy: req.userId, grantedAt: new Date() }] as any;
      await card.save();
    } else if (action === "remove" && existing) {
      card.editors = (card.editors || []).filter((entry: any) => String(entry.user) !== userId) as any;
      await card.save();
    }

    await writeAuditEvent({
      req,
      action: action === "add" ? "card.edit_access_granted" : "card.edit_access_revoked",
      message: `${String(req.user?.username || "Someone")} ${action === "add" ? "gave" : "took back"} edit rights on "${card.title}" ${action === "add" ? "to" : "from"} ${(target as any).username || (target as any).email}`,
      category: "access",
      target: { id: card._id, type: "card", label: card.title },
      meta: { userId, action },
    });

    const fresh = await Card.findById(card._id);
    res.json({
      message: action === "add" ? "Edit access granted" : "Edit access removed",
      editors: (fresh?.editors || []).map((entry: any) => String(entry.user)),
      access: cardAccessPayload(fresh, actorOf(req)),
    });
  } catch (error) {
    console.error("Update card editors error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

// PATCH /api/boards/:boardId/lists/:listId/cards/:cardId - Update a card
router.patch("/:cardId", boardAuth(), async (req: BoardAuthRequest, res: Response) => {
  try {
    const boardId = req.params.boardId as string;
    const listId = req.params.listId as string;
    const existingCard = await Card.findById(req.params.cardId);
    if (!existingCard) {
      return res.status(404).json({ message: "Card not found" });
    }

    if (!mayEditCard(req, existingCard)) return denyReadOnly(res);

    // Guest role check: can only edit cards they're assigned to
    if (req.boardRole === "guest") {
      const isAssigned = existingCard.members.some(
        (m) => m.toString() === req.userId
      );
      if (!isAssigned) {
        return res
          .status(403)
          .json({ message: "Guests can only edit cards they are assigned to" });
      }
    }

    const updateData: Record<string, unknown> = { ...req.body };

    // Accounting state is a copy of the sale's. A card PATCH may repeat the current value, but it
    // may not move it: the handoff, the receive and the close own that field.
    const derivedAccountingFields = getChangedDerivedCardFields(updateData, existingCard);
    if (derivedAccountingFields.length) {
      return res.status(409).json({
        message: "Accounting status comes from the sale. Use Send to accounting on the sale.",
        code: "CARD_FIELD_DERIVED",
        fields: derivedAccountingFields,
      });
    }

    const linkedOrder = existingCard.orderId
      ? await Order.findById(existingCard.orderId).select("status accountingStatus customerTotal amountPaid")
      : null;

    // The card holds no money at all any more: the sale does. Refuse the write instead of letting
    // mongoose drop an unknown path and report success for a change that never happened.
    const removedMoneyFields = getAttemptedRemovedCardMoneyFields(updateData);
    if (removedMoneyFields.length) {
      return res.status(409).json({
        message: "Money lives on the sale. Record payments, covering and services on the sale.",
        code: "CARD_FIELD_REMOVED",
        fields: removedMoneyFields,
      });
    }

    // Once the sale is closed, the card stage follows the sale. Without this, "Close sale" on a
    // closed sale could drag a Won case back to another stage and lie about the money.
    if (Object.prototype.hasOwnProperty.call(updateData, "salesStage") && linkedOrder) {
      if (isSaleFinanciallyClosed(linkedOrder)) {
        return res.status(409).json({
          message: "This sale is closed; its stage follows the order. Reopen it with an amendment to change the stage.",
        });
      }
    }

    // Keep the two state fields equal: the card form writes status, the list and counters read
    // salesStage. A closed sale owns its stage, so its stage is left alone here.
    const saleIsClosed = Boolean(linkedOrder && isSaleFinanciallyClosed(linkedOrder));
    const synced = syncCardState({ status: updateData.status, salesStage: updateData.salesStage });
    if (synced.status !== undefined) updateData.status = synced.status;
    if (synced.salesStage !== undefined && !(saleIsClosed && !Object.prototype.hasOwnProperty.call(updateData, "salesStage"))) {
      updateData.salesStage = synced.salesStage;
    }

    const previousStatus = existingCard.status || "New";
    const previousArchived = Boolean(existingCard.archived);
    const previousAgentId = existingCard.agent ? existingCard.agent.toString() : "";
    const previousMemberIds = new Set((existingCard.members || []).map((m: any) => m.toString()));
    if (typeof updateData.status === "string") {
      const nextStatus = updateData.status;
      if (!CARD_STATUSES.includes(nextStatus as (typeof CARD_STATUSES)[number])) {
        return res.status(400).json({ message: `Invalid status "${nextStatus}"` });
      }
      if (!canTransitionCardStatus(existingCard.status || "New", nextStatus)) {
        return res.status(400).json({
          message: `Cannot transition from "${existingCard.status}" to "${nextStatus}"`,
        });
      }
      const salePaymentStatus = linkedOrder ? cardPaymentStatusFromOrder(linkedOrder) : "";
      const requirementError = validateStatusRequirements(nextStatus, updateData, existingCard, salePaymentStatus);
      if (requirementError) {
        return res.status(400).json({ message: requirementError });
      }
    }
    if (Object.prototype.hasOwnProperty.call(updateData, "dueDate")) {
      updateData.dueReminder24hSent = false;
      updateData.dueReminder24hSentAt = null;
      updateData.dueReminder1hSent = false;
      updateData.dueReminder1hSentAt = null;
      updateData.dueReminderDueSent = false;
      updateData.dueReminderDueSentAt = null;
    }
    if (Object.prototype.hasOwnProperty.call(updateData, "dueComplete")) {
      const nextDueComplete = Boolean(updateData.dueComplete);
      const wasDueComplete = Boolean(existingCard.dueComplete);
      if (nextDueComplete && !wasDueComplete) {
        updateData.completedAt = new Date();
      } else if (!nextDueComplete && wasDueComplete) {
        updateData.completedAt = null;
      } else if (nextDueComplete && !existingCard.completedAt) {
        // Backfill completion timestamp for already-completed legacy cards.
        updateData.completedAt = new Date();
      }
    }
    if (
      Object.prototype.hasOwnProperty.call(updateData, "arrivalDate") ||
      Object.prototype.hasOwnProperty.call(updateData, "checkInDate")
    ) {
      updateData.arrivalReminder3dSent = false;
      updateData.arrivalReminder3dSentAt = null;
      updateData.arrivalReminder1dSent = false;
      updateData.arrivalReminder1dSentAt = null;
      updateData.confirmationEscalationSent = false;
      updateData.confirmationEscalationSentAt = null;
    }
    if (
      Object.prototype.hasOwnProperty.call(updateData, "supplierConfirmationNumber") ||
      Object.prototype.hasOwnProperty.call(updateData, "hotelConfirmationNumber") ||
      Object.prototype.hasOwnProperty.call(updateData, "status")
    ) {
      updateData.confirmationEscalationSent = false;
      updateData.confirmationEscalationSentAt = null;
    }

    const handoverKeys = [
      "handoverStatus",
      "handoverSummary",
      "handoverDone",
      "handoverPending",
      "handoverPendingState",
      "handoverBlocker",
      "handoverNextAction",
      "handoverNextOwner",
    ];
    const hasHandoverUpdate = handoverKeys.some((key) =>
      Object.prototype.hasOwnProperty.call(updateData, key)
    );
    if (hasHandoverUpdate) {
      if (Object.prototype.hasOwnProperty.call(updateData, "handoverPendingState")) {
        const pendingState = String(updateData.handoverPendingState || "No");
        if (pendingState !== "Yes" && pendingState !== "No") {
          return res.status(400).json({ message: 'Pending must be "Yes" or "No"' });
        }
      }

      if (Object.prototype.hasOwnProperty.call(updateData, "handoverNextOwner")) {
        const rawNextOwner = updateData.handoverNextOwner;
        const nextOwnerId = String(rawNextOwner || "").trim();
        if (!nextOwnerId) {
          updateData.handoverNextOwner = "";
        } else {
          if (!/^[a-fA-F0-9]{24}$/.test(nextOwnerId)) {
            return res.status(400).json({ message: "Invalid next owner" });
          }
          const board = await Board.findById(boardId).select("owner members");
          const ownerId = board?.owner ? String(board.owner) : "";
          const isBoardMember = Boolean(
            board &&
              (ownerId === nextOwnerId ||
                (board.members || []).some((m: any) => String(m.user) === nextOwnerId))
          );
          if (!isBoardMember) {
            return res.status(400).json({ message: "Next owner must be a board member" });
          }
          updateData.handoverNextOwner = nextOwnerId;
        }
      }

      updateData.handoverUpdatedAt = new Date();
      updateData.handoverUpdatedBy = req.userId as string;
      updateData.handoverReminderSentAt = null;
      updateData.handoverReminderCount = 0;
    }

    const explicitBookingRef = String(updateData.bookingRef || "").trim();
    const targetSource =
      typeof updateData.source === "string" ? String(updateData.source) : String(existingCard.source || "");
    const targetAgency =
      typeof updateData.agencyName === "string"
        ? String(updateData.agencyName)
        : String(existingCard.agencyName || "");
    if (!explicitBookingRef && !String(existingCard.bookingRef || "").trim() && shouldAutoGenerateCaseRef(targetSource)) {
      updateData.bookingRef = await generateCaseReference();
      req.log?.info(
        {
          event: "case.ref.generated",
          boardId,
          cardId: existingCard._id.toString(),
          bookingRef: updateData.bookingRef,
          source: targetSource,
        },
        "Auto-generated case reference on update"
      );
    }

    // followUpChannel is an enum: an empty string is not a valid value and used to be stored
    // silently, then crash the next card.save() (creating the sale) with a validation error.
    if (Object.prototype.hasOwnProperty.call(updateData, "followUpChannel") && !String(updateData.followUpChannel || "").trim()) {
      delete updateData.followUpChannel;
    }

    // The screen can send the populated agent or member back instead of its id; store the id.
    if (updateData.agent && typeof updateData.agent === "object") {
      updateData.agent = (updateData.agent as any)._id || null;
    }
    if (Array.isArray(updateData.members)) {
      updateData.members = (updateData.members as any[])
        .map((entry) => (entry && typeof entry === "object" ? entry._id : entry))
        .filter(Boolean);
    }

    const card = await Card.findByIdAndUpdate(req.params.cardId, updateData, {
      new: true,
      runValidators: true,
    })
      .populate("creator", "username email")
      .populate("agent", "username email")
      .populate("members", "username email")
      .populate("comments.author", "username email");

    if (!card) {
      return res.status(404).json({ message: "Card not found" });
    }

    // Emit real-time update
    try {
      const io = getSocketInstance();
      io.to(`board:${boardId}`).emit("card:updated", { card, userId: req.userId });
      console.log(`🔄 Broadcasted card update to board:${boardId}`);
    } catch (socketError) {
      console.error("Socket broadcast error:", socketError);
    }

    const updatedFields = Object.keys(req.body || {});
    const nextStatus = typeof req.body?.status === "string" ? req.body.status : previousStatus;
    const statusChanged = nextStatus !== previousStatus;
    const agentChanged = Object.prototype.hasOwnProperty.call(req.body || {}, "agent") &&
      (req.body.agent || "") !== previousAgentId;
    const membersChanged = Array.isArray(req.body?.members);
    const supplierConfChanged = Object.prototype.hasOwnProperty.call(req.body || {}, "supplierConfirmationNumber");
    const hotelConfChanged = Object.prototype.hasOwnProperty.call(req.body || {}, "hotelConfirmationNumber");

    let activityType = "card_updated";
    if (statusChanged && !agentChanged && !membersChanged) activityType = "card_status_changed";
    if (agentChanged || membersChanged) activityType = "card_assignment_changed";

    const details: string[] = [];
    if (statusChanged) {
      details.push(`status ${previousStatus} -> ${nextStatus}`);
    }

    if (agentChanged) {
      const oldAgentName = previousAgentId
        ? ((await User.findById(previousAgentId).select("username")) as any)?.username || "Unassigned"
        : "Unassigned";
      const newAgentId = req.body.agent ? String(req.body.agent) : "";
      const newAgentName = newAgentId
        ? ((await User.findById(newAgentId).select("username")) as any)?.username || "Unassigned"
        : "Unassigned";
      details.push(`agent ${oldAgentName} -> ${newAgentName}`);
    }

    if (membersChanged) {
      const nextMemberIds = new Set((req.body.members || []).map((m: any) => String(m)));
      const added = Array.from(nextMemberIds).filter((id) => !previousMemberIds.has(id)).length;
      const removed = Array.from(previousMemberIds).filter((id) => !nextMemberIds.has(id)).length;
      if (added > 0 || removed > 0) {
        details.push(`members +${added}/-${removed}`);
      }
    }

    if (statusChanged) {
      req.log?.info(
        {
          event: "ticket.status_changed",
          cardId: card._id.toString(),
          boardId,
          from: previousStatus,
          to: nextStatus,
        },
        "Ticket status changed"
      );
    }

    if (agentChanged || membersChanged) {
      req.log?.info(
        {
          event: "ticket.assignment_changed",
          cardId: card._id.toString(),
          boardId,
          agentChanged,
          membersChanged,
        },
        "Ticket assignment changed"
      );
    }

    if (supplierConfChanged || hotelConfChanged) {
      req.log?.info(
        {
          event: "booking.confirmation_updated",
          cardId: card._id.toString(),
          boardId,
          supplierConfChanged,
          hotelConfChanged,
        },
        "Booking confirmation fields updated"
      );
    }

    if (card) {
      if (typeof req.body?.type === "string") {
        card.slaType = req.body.type;
        card.slaDueAt = computeSlaDue(req.body.type, card.slaStartedAt || card.createdAt) || undefined;
      }
      card.slaStatus = deriveSlaStatus(card);
      await card.save();
    }

    const activityMessage = details.length > 0
      ? `Updated "${card.title}" (${details.join(", ")})`
      : updatedFields.includes("dueDate")
      ? `Updated due date for "${card.title}"`
      : `Updated card "${card.title}"`;

    await recordActivity({
      boardId,
      actorId: req.userId as string,
      type: activityType,
      message: activityMessage,
      listId: card.list.toString(),
      cardId: card._id.toString(),
      meta: { fields: updatedFields },
      notifyMembers: true,
    });
    const archivedChanged =
      Object.prototype.hasOwnProperty.call(req.body || {}, "archived") &&
      Boolean((card as any).archived) !== previousArchived;

    let auditAction = "card.updated";
    let auditMessage = activityMessage;
    if (archivedChanged) {
      const nextArchived = Boolean((card as any).archived);
      auditAction = nextArchived ? "card.archived" : "card.unarchived";
      auditMessage = nextArchived
        ? `Archived card "${card.title}"`
        : `Restored card "${card.title}" from archive`;
    } else if (statusChanged) {
      auditAction = "card.status_changed";
    } else if (agentChanged || membersChanged) {
      auditAction = "card.assignment_changed";
    }

    await writeAuditEvent({
      req,
      action: auditAction,
      message: auditMessage,
      category: "card",
      channel: "cards",
      board: { id: boardId, title: req.board?.title },
      list: { id: card.list },
      card: { id: card._id, title: card.title },
      target: { id: card._id, type: "card", label: card.title },
      meta: { fields: updatedFields, statusFrom: previousStatus, statusTo: nextStatus },
    });

    if (hasHandoverUpdate) {
      await writeAuditEvent({
        req,
        action: "handover.updated",
        message: `Updated handover details for "${card.title}"`,
        category: "handover",
        channel: "handover",
        board: { id: boardId, title: req.board?.title },
        list: { id: card.list },
        card: { id: card._id, title: card.title },
        target: { id: card._id, type: "card", label: card.title },
        meta: {
          fields: handoverKeys.filter((key) => Object.prototype.hasOwnProperty.call(req.body || {}, key)),
          handoverStatus: card.handoverStatus,
          handoverPendingState: card.handoverPendingState,
        },
      });
    }

    res.json(card);
  } catch (error) {
    console.error("Update card error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

// DELETE /api/boards/:boardId/lists/:listId/cards/:cardId - Delete a card
router.delete("/:cardId", boardAuth("admin"), async (req: BoardAuthRequest, res: Response) => {
  try {
    const boardId = req.params.boardId as string;
    const card = await Card.findById(req.params.cardId);
    if (!card) {
      return res.status(404).json({ message: "Card not found" });
    }

    const listId = card.list.toString();
    await Card.findByIdAndDelete(req.params.cardId);

    // Emit real-time update
    try {
      const io = getSocketInstance();
      io.to(`board:${boardId}`).emit("card:deleted", {
        cardId: req.params.cardId,
        listId,
        userId: req.userId,
      });
      console.log(`🔄 Broadcasted card deletion to board:${boardId}`);
    } catch (socketError) {
      console.error("Socket broadcast error:", socketError);
    }

    await recordActivity({
      boardId,
      actorId: req.userId as string,
      type: "card_deleted",
      message: `Deleted card "${card.title}"`,
      listId,
      cardId: card._id.toString(),
      notifyMembers: true,
    });
    await writeAuditEvent({
      req,
      action: "card.deleted",
      message: `Deleted card "${card.title}"`,
      category: "card",
      channel: "cards",
      board: { id: boardId, title: req.board?.title },
      list: { id: listId },
      card: { id: card._id, title: card.title },
      target: { id: card._id, type: "card", label: card.title },
    });

    res.json({ message: "Card deleted" });
  } catch (error) {
    console.error("Delete card error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

// POST /api/boards/:boardId/lists/:listId/cards/reorder - Reorder / move cards
router.post("/reorder", boardAuth(), async (req: BoardAuthRequest, res: Response) => {
  try {
    const boardId = req.params.boardId as string;
    const listId = req.params.listId as string;
    const { cardId, newPosition, newListId } = req.body;

    if (!cardId || newPosition === undefined) {
      return res
        .status(400)
        .json({ message: "cardId and newPosition are required" });
    }

    const card = await Card.findById(cardId);
    if (!card) {
      return res.status(404).json({ message: "Card not found" });
    }

    // Moving a case between lists is an edit of that case.
    if (!mayEditCard(req, card)) return denyReadOnly(res);

    const oldListId = card.list.toString();
    const targetListId = newListId || oldListId;

    // Validate target list exists and belongs to this board
    if (targetListId !== oldListId) {
      const targetList = await List.findById(targetListId);
      if (!targetList || targetList.board.toString() !== boardId) {
        return res.status(400).json({ message: "Invalid target list" });
      }
    }

    if (targetListId !== oldListId) {
      // Moving to a different list
      // Decrement positions in old list for cards after the moved card
      await Card.updateMany(
        { list: oldListId, position: { $gt: card.position } },
        { $inc: { position: -1 } }
      );

      // Increment positions in new list for cards at/after the target position
      await Card.updateMany(
        { list: targetListId, position: { $gte: newPosition } },
        { $inc: { position: 1 } }
      );

      card.list = targetListId as any;
      card.position = newPosition;
      await card.save();
      console.log(`✅ Card "${card.title}" moved from list ${oldListId} → ${targetListId} (position: ${newPosition})`);
    } else {
      // Reorder within same list
      const oldPosition = card.position;

      if (oldPosition < newPosition) {
        await Card.updateMany(
          {
            list: oldListId,
            position: { $gt: oldPosition, $lte: newPosition },
          },
          { $inc: { position: -1 } }
        );
      } else if (oldPosition > newPosition) {
        await Card.updateMany(
          {
            list: oldListId,
            position: { $gte: newPosition, $lt: oldPosition },
          },
          { $inc: { position: 1 } }
        );
      }

      card.position = newPosition;
      await card.save();
    }

    // Emit real-time update to all users viewing the board
    try {
      const io = getSocketInstance();
      io.to(`board:${boardId}`).emit("card:moved", {
        cardId: card._id,
        oldListId,
        newListId: targetListId,
        newPosition,
        userId: req.userId,
      });
      console.log(`🔄 Broadcasted card move to board:${boardId}`);
    } catch (socketError) {
      console.error("Socket broadcast error:", socketError);
    }

    await recordActivity({
      boardId,
      actorId: req.userId as string,
      type: targetListId !== oldListId ? "card_moved" : "card_reordered",
      message:
        targetListId !== oldListId
          ? `Moved card "${card.title}" to another list`
          : `Reordered card "${card.title}"`,
      listId: targetListId,
      cardId: card._id.toString(),
      meta: { oldListId, newListId: targetListId, newPosition },
      notifyMembers: targetListId === oldListId,
    });
    await writeAuditEvent({
      req,
      action: targetListId !== oldListId ? "card.moved" : "card.reordered",
      message:
        targetListId !== oldListId
          ? `Moved card "${card.title}" to another list`
          : `Reordered card "${card.title}"`,
      category: "card",
      channel: "cards",
      board: { id: boardId, title: req.board?.title },
      list: { id: targetListId },
      card: { id: card._id, title: card.title },
      target: { id: card._id, type: "card", label: card.title },
      meta: { oldListId, newListId: targetListId, newPosition, fromListId: listId },
    });

    // Create notifications when card moves between lists
    if (targetListId !== oldListId) {
      try {
        const currentUser = await User.findById(req.userId);
        const [oldList, newList] = await Promise.all([
          List.findById(oldListId),
          List.findById(targetListId),
        ]);
        const boardWithMembers = await Board.findById(boardId).populate("members.user", "username email");

        if (boardWithMembers && oldList && newList) {
          const recipients: string[] = [];
          boardWithMembers.members.forEach((member: any) => {
            const userId = member.user?._id ? member.user._id.toString() : member.user?.toString();
            if (userId && userId !== req.userId) {
              recipients.push(userId);
            }
          });

          const notifications = recipients.map((recipientId) => ({
            recipient: recipientId,
            sender: req.userId,
            type: "card_moved" as const,
            card: card._id,
            board: boardWithMembers._id,
            message: `${currentUser?.username} moved "${card.title}" from "${oldList.title}" to "${newList.title}"`,
            read: false,
          }));

          if (notifications.length > 0) {
            await Notification.insertMany(notifications);
            emitNotifications(
              notifications.map((n) => ({
                recipient: n.recipient,
                message: n.message,
                type: n.type,
                card: n.card,
                board: n.board,
              }))
            );
            console.log(`✉️ Created ${notifications.length} move notification(s) for card "${card.title}"`);
          }
        }
      } catch (notifError) {
        console.error("Failed to create move notifications:", notifError);
      }
    }

    res.json({ message: "Card reordered" });
  } catch (error) {
    console.error("Reorder card error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

// POST /api/boards/:boardId/lists/:listId/cards/:cardId/comments - Add comment
router.post("/:cardId/comments", boardAuth(), async (req: BoardAuthRequest, res: Response) => {
  try {
    const { text } = req.body;

    if (!text) {
      return res.status(400).json({ message: "Comment text is required" });
    }

    const card = await Card.findById(req.params.cardId);
    if (!card) {
      return res.status(404).json({ message: "Card not found" });
    }

    if (!mayEditCard(req, card)) return denyReadOnly(res);

    card.comments.push({
      text,
      author: req.userId as any,
      createdAt: new Date(),
    });

    await card.save();
    await card.populate("creator", "username email");
    await card.populate("agent", "username email");
    await card.populate("comments.author", "username email");
    await card.populate("members", "username email");

    // Create notifications for board members and mentions
    try {
      const currentUser = await User.findById(req.userId);

      if (!req.board) {
        throw new Error("Board not available");
      }

      const boardWithMembers = await Board.findById(req.board._id).populate("members.user", "username email");
      if (!boardWithMembers) throw new Error("Board not found");

      const members = boardWithMembers.members || [];
      const usernameMap: Record<string, string> = {};
      members.forEach((m: any) => {
        const u = m.user;
        if (u?.username) usernameMap[u.username.toLowerCase()] = u._id.toString();
      });

      // Extract @mentions in a forgiving way: split on whitespace, trim punctuation.
      const mentionIds = new Set<string>();
      const tokens = text.split(/\s+/);
      tokens.forEach((t: string) => {
        if (!t.startsWith("@") || t.length < 2) return;
        const raw = t.slice(1).replace(/[.,!?;:)\]]+$/, "");
        const username = raw.toLowerCase();
        const uid = usernameMap[username];
        if (uid && uid !== req.userId) mentionIds.add(uid);
      });

      // Recipients for generic comment (exclude mentions to avoid double)
      const commentRecipients: string[] = [];
      members.forEach((member: any) => {
        const userId = member.user?._id?.toString();
        if (!userId || userId === req.userId) return;
        if (mentionIds.has(userId)) return;
        commentRecipients.push(userId);
      });

      const notifications: any[] = [];

      commentRecipients.forEach((recipientId) => {
        notifications.push({
          recipient: recipientId,
          sender: req.userId,
          type: "comment" as const,
          card: card._id,
          board: boardWithMembers._id,
          message: `${currentUser?.username} commented on "${card.title}"`,
          commentText: text,
          read: false,
        });
      });

      mentionIds.forEach((recipientId) => {
        notifications.push({
          recipient: recipientId,
          sender: req.userId,
          type: "mention" as const,
          card: card._id,
          board: boardWithMembers._id,
          message: `${currentUser?.username} mentioned you in "${card.title}"`,
          commentText: text,
          read: false,
        });
      });

      if (notifications.length > 0) {
        await Notification.insertMany(notifications);
        emitNotifications(
          notifications.map((n) => ({
            recipient: n.recipient,
            message: n.message,
            type: n.type,
            card: n.card,
            board: n.board,
            commentText: n.commentText,
          }))
        );
      }
    } catch (notifError) {
      console.error("Failed to create notifications:", notifError);
    }

    // Emit real-time update for comment
    try {
      const io = getSocketInstance();
      const boardId = req.params.boardId as string;
      io.to(`board:${boardId}`).emit("card:updated", { card, userId: req.userId });
      console.log(`🔄 Broadcasted comment update to board:${boardId}`);
    } catch (socketError) {
      console.error("Socket broadcast error:", socketError);
    }

    await recordActivity({
      boardId: req.params.boardId as string,
      actorId: req.userId as string,
      type: "comment_added",
      message: `Commented on "${card.title}"`,
      listId: card.list.toString(),
      cardId: card._id.toString(),
    });
    await writeAuditEvent({
      req,
      action: "comment.created",
      message: `Added a comment on "${card.title}"`,
      category: "comment",
      channel: "comments",
      board: { id: req.params.boardId as string, title: req.board?.title },
      list: { id: card.list },
      card: { id: card._id, title: card.title },
      target: { id: card._id, type: "card", label: card.title },
      meta: { commentLength: String(text).length },
    });

    res.json(card);
  } catch (error) {
    console.error("Add comment error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

// PATCH /api/boards/:boardId/lists/:listId/cards/:cardId/comments/:commentId - Edit comment
router.patch("/:cardId/comments/:commentId", boardAuth(), async (req: BoardAuthRequest, res: Response) => {
  try {
    const { text } = req.body;

    if (!text) {
      return res.status(400).json({ message: "Comment text is required" });
    }

    const card = await Card.findById(req.params.cardId);
    if (!card) {
      return res.status(404).json({ message: "Card not found" });
    }

    if (!mayEditCard(req, card)) return denyReadOnly(res);

    const comment = (card.comments as any).id(req.params.commentId);
    if (!comment) {
      return res.status(404).json({ message: "Comment not found" });
    }

    // Guest role check: can only edit own comments
    if (req.boardRole === "guest") {
      if (comment.author.toString() !== req.userId) {
        return res
          .status(403)
          .json({ message: "Guests can only edit their own comments" });
      }
    }

    comment.text = text;
    await card.save();
    await card.populate("creator", "username email");
    await card.populate("agent", "username email");
    await card.populate("comments.author", "username email");
    await card.populate("members", "username email");
    await writeAuditEvent({
      req,
      action: "comment.updated",
      message: `Edited a comment on "${card.title}"`,
      category: "comment",
      channel: "comments",
      board: { id: req.params.boardId as string, title: req.board?.title },
      list: { id: card.list },
      card: { id: card._id, title: card.title },
      target: { id: req.params.commentId, type: "comment", label: card.title },
      meta: { commentLength: String(text).length },
    });

    res.json(card);
  } catch (error) {
    console.error("Edit comment error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

// DELETE /api/boards/:boardId/lists/:listId/cards/:cardId/comments/:commentId - Delete comment
router.delete("/:cardId/comments/:commentId", boardAuth(), async (req: BoardAuthRequest, res: Response) => {
  try {
    const card = await Card.findById(req.params.cardId);
    if (!card) {
      return res.status(404).json({ message: "Card not found" });
    }

    if (!mayEditCard(req, card)) return denyReadOnly(res);

    const comment = (card.comments as any).id(req.params.commentId);
    if (!comment) {
      return res.status(404).json({ message: "Comment not found" });
    }
    const deletedCommentText = String(comment.text || "");

    // Guest role check: can only delete own comments
    if (req.boardRole === "guest") {
      if (comment.author.toString() !== req.userId) {
        return res
          .status(403)
          .json({ message: "Guests can only delete their own comments" });
      }
    }

    (card.comments as any).pull(req.params.commentId);
    await card.save();
    await card.populate("creator", "username email");
    await card.populate("agent", "username email");
    await card.populate("comments.author", "username email");
    await card.populate("members", "username email");
    await writeAuditEvent({
      req,
      action: "comment.deleted",
      message: `Deleted a comment from "${card.title}"`,
      category: "comment",
      channel: "comments",
      board: { id: req.params.boardId as string, title: req.board?.title },
      list: { id: card.list },
      card: { id: card._id, title: card.title },
      target: { id: req.params.commentId, type: "comment", label: card.title },
      meta: { commentLength: deletedCommentText.length },
    });

    res.json(card);
  } catch (error) {
    console.error("Delete comment error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

// POST /api/boards/:boardId/lists/:listId/cards/:cardId/attachments - Upload attachment
router.post(
  "/:cardId/attachments",
  boardAuth(),
  upload.single("file"),
  async (req: BoardAuthRequest, res: Response) => {
    try {
      if (!req.file) {
        return res.status(400).json({ message: "No file uploaded" });
      }

      const card = await Card.findById(req.params.cardId);
      if (!card) {
        // Clean up uploaded file
        safeUnlink(req.file.path);
        return res.status(404).json({ message: "Card not found" });
      }

      if (!mayEditCard(req, card)) {
        safeUnlink(req.file.path);
        return denyReadOnly(res);
      }

      let attachmentUrl = `/uploads/${req.file.filename}`;
      let cloudinaryPublicId = "";
      let cloudinaryResourceType = "";

      if (isCloudinaryConfigured) {
        const uploaded = await uploadAttachmentToCloudinary(req.file.path, req.file.originalname);
        attachmentUrl = uploaded.url;
        cloudinaryPublicId = uploaded.publicId;
        cloudinaryResourceType = uploaded.resourceType;
        safeUnlink(req.file.path);
      }

      card.attachments.push({
        name: req.file.originalname,
        url: attachmentUrl,
        type: req.file.mimetype,
        cloudinaryPublicId,
        cloudinaryResourceType,
      });

      await card.save();
      await card.populate("creator", "username email");
      await card.populate("agent", "username email");
      await card.populate("members", "username email");
      await card.populate("comments.author", "username email");
      await writeAuditEvent({
        req,
        action: "attachment.added",
        message: `Added attachment "${req.file.originalname}" to "${card.title}"`,
        category: "attachment",
        channel: "attachments",
        board: { id: req.params.boardId as string, title: req.board?.title },
        list: { id: card.list },
        card: { id: card._id, title: card.title },
        target: { type: "attachment", label: req.file.originalname },
        meta: { mimeType: req.file.mimetype, size: req.file.size },
      });

      res.json(card);
    } catch (error) {
      safeUnlink(req.file?.path);
      console.error("Upload attachment error:", error);
      res.status(500).json({ message: "Server error" });
    }
  }
);

// DELETE /api/boards/:boardId/lists/:listId/cards/:cardId/attachments/:attachmentId
router.delete(
  "/:cardId/attachments/:attachmentId",
  boardAuth(),
  async (req: BoardAuthRequest, res: Response) => {
    try {
      const card = await Card.findById(req.params.cardId);
      if (!card) {
        return res.status(404).json({ message: "Card not found" });
      }

      if (!mayEditCard(req, card)) return denyReadOnly(res);

      const attachment = (card.attachments as any).id(req.params.attachmentId);
      if (!attachment) {
        return res.status(404).json({ message: "Attachment not found" });
      }
      const deletedAttachmentName = String(attachment.name || "");

      const cloudinaryPublicId = String(attachment.cloudinaryPublicId || "");
      if (cloudinaryPublicId) {
        await deleteCloudinaryAttachment(
          cloudinaryPublicId,
          String(attachment.cloudinaryResourceType || "image")
        );
      } else if (String(attachment.url || "").startsWith("/uploads/")) {
        // Backward-compatible local file cleanup for older attachments.
        const filePath = path.join(UPLOADS_DIR, path.basename(String(attachment.url)));
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
      }

      (card.attachments as any).pull(req.params.attachmentId);
      await card.save();
      await card.populate("creator", "username email");
      await card.populate("agent", "username email");
      await card.populate("members", "username email");
      await card.populate("comments.author", "username email");
      await writeAuditEvent({
        req,
        action: "attachment.deleted",
        message: `Removed attachment "${deletedAttachmentName}" from "${card.title}"`,
        category: "attachment",
        channel: "attachments",
        board: { id: req.params.boardId as string, title: req.board?.title },
        list: { id: card.list },
        card: { id: card._id, title: card.title },
        target: { id: req.params.attachmentId, type: "attachment", label: deletedAttachmentName },
      });

      res.json(card);
    } catch (error) {
      console.error("Delete attachment error:", error);
      res.status(500).json({ message: "Server error" });
    }
  }
);

export default router;
