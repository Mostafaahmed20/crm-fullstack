import { Response, Router } from "express";
import { Card } from "../models/Card.js";
import { Quotation } from "../models/Quotation.js";
import { boardAuth, BoardAuthRequest } from "../middleware/boardAuth.js";
import { writeAuditEvent } from "../lib/audit.js";
import { authMiddleware, requireVerifiedEmail, requireWorkflowRole } from "../middleware/auth.js";
import { CustomerProfile } from "../models/CustomerProfile.js";
import { Order, calculateOrderSupplierCost } from "../models/Order.js";
import { OrderFulfillment } from "../models/OrderFulfillment.js";
import { OrderTraveler } from "../models/OrderTraveler.js";
import { ensureCustomerProfileForCard } from "../lib/customerProfile.js";
import { TravelService } from "../models/TravelService.js";
import { mergeQuotationAndServices } from "../lib/orderItemMerge.js";
import { canEditCard } from "../lib/cardAccess.js";
import { currencyFromServices, linesFromServices, priceIncomingLines, syncDraftLines } from "../lib/quotationDraft.js";
import { nextOrderNumber, nextReservationReference } from "../models/Counter.js";

const router = Router({ mergeParams: true });
// Quoting is work on one case, so the case decides who may do it: its owner, the people the owner
// added, and an admin. Board membership is not the gate here, reading the board still is.
router.use(authMiddleware, requireVerifiedEmail, boardAuth());


async function getRequest(cardId: string, boardId: string) {
  const card = await Card.findById(cardId).populate("list", "board");
  if (!card || String((card.list as any)?.board) !== boardId) return null;
  return card;
}

async function activeServices(cardId: unknown) {
  return TravelService.find({ card: cardId, status: { $ne: "Cancelled" } }).sort({ createdAt: 1 });
}

/**
 * The quote the editor should show: the draft (kept in step with the travel services), the
 * last version that was sent or accepted (frozen), or - when there is no quote yet - the lines
 * the services already imply. `?fresh=1` starts a new version from the current services.
 */
router.get("/:cardId/quotations/draft", async (req: BoardAuthRequest, res: Response) => {
  const card = await getRequest(req.params.cardId, req.params.boardId);
  if (!card) return res.status(404).json({ message: "Travel request not found" });

  const services = await activeServices(card._id);
  const fresh = String(req.query.fresh || "") === "1";
  const latest = fresh ? null : await Quotation.findOne({ card: card._id }).sort({ version: -1 });

  if (!latest) {
    return res.json({
      quotation: null,
      lines: linesFromServices(services),
      currency: services.length ? currencyFromServices(services) : "USD",
      generated: services.length > 0,
      frozen: false,
    });
  }

  if (latest.status !== "Draft") {
    return res.json({ quotation: latest, lines: latest.lines, currency: latest.currency, generated: false, frozen: true });
  }

  const { lines, changed } = syncDraftLines(latest.lines as any, services);
  const currency = services.length ? currencyFromServices(services) : latest.currency;
  if (changed || currency !== latest.currency) {
    latest.lines = lines as any;
    latest.currency = currency;
    await latest.save();
  }
  return res.json({
    quotation: latest,
    lines: latest.lines,
    currency: latest.currency,
    generated: services.length > 0,
    frozen: false,
  });
});

async function ensureSupplierBookingRows(order: InstanceType<typeof Order>, card: InstanceType<typeof Card>) {
  await Promise.all(order.items.map((item) => OrderFulfillment.updateOne(
    { orderId: order._id, orderItemId: item._id, status: { $ne: "cancelled" } },
    { $setOnInsert: {
      orderId: order._id,
      orderItemId: item._id,
      supplierName: String(item.metadata?.supplierName || card.supplierName || "").trim(),
      supplierReference: order.items.length === 1 ? String(card.supplierConfirmationNumber || "").trim() : "",
      hotelConfirmationNumber: order.items.length === 1 ? String(card.hotelConfirmationNumber || "").trim() : "",
      serviceType: item.productType,
      status: "pending",
    } },
    { upsert: true, setDefaultsOnInsert: true }
  )));
  const travelerName = String(card.requester || "").trim();
  const nameParts = travelerName.split(/\s+/).filter(Boolean);
  if (!travelerName.includes("@") && nameParts.length >= 1 && !(await OrderTraveler.exists({ orderId: order._id }))) {
    const firstName = nameParts.shift()!;
    await OrderTraveler.create({
      orderId: order._id,
      firstName,
      lastName: nameParts.join(" "),
      email: String(card.customerEmail || ""),
      phone: String(card.customerPhone || ""),
    });
  }
}

router.get("/:cardId/quotations", async (req: BoardAuthRequest, res: Response) => {
  const card = await getRequest(req.params.cardId, req.params.boardId);
  if (!card) return res.status(404).json({ message: "Travel request not found" });
  res.json(await Quotation.find({ card: card._id }).sort({ version: -1 }));
});

router.post("/:cardId/quotations", requireWorkflowRole("sales"), async (req: BoardAuthRequest, res: Response) => {
  const card = await getRequest(req.params.cardId, req.params.boardId);
  if (!card) return res.status(404).json({ message: "Travel request not found" });
  if (!canEditCard(card, req.user || { id: String(req.userId || "") })) {
    return res.status(403).json({ message: "This case is read-only for you. Only its owner and the people they add can change it.", code: "CARD_READ_ONLY" });
  }
  const services = await activeServices(card._id);
  const lines = priceIncomingLines(Array.isArray(req.body.lines) ? req.body.lines : [], services);
  const latest = await Quotation.findOne({ card: card._id }).sort({ version: -1 }).select("version");
  const quotation = await Quotation.create({
    card: card._id,
    version: (latest?.version || 0) + 1,
    currency: String(req.body.currency || (services.length ? currencyFromServices(services) : "USD")).toUpperCase(),
    lines,
    notes: String(req.body.notes || ""),
    createdBy: req.userId,
  });

  // Quoting a request is the moment the client becomes real: create or reuse their profile
  // from the card's name and phone so nobody has to retype it later.
  try {
    await ensureCustomerProfileForCard(card, String(req.userId));
  } catch (error) {
    req.log?.error({ err: error }, "Failed to ensure a client profile while quoting");
  }

  res.status(201).json(quotation);
});

router.patch("/:cardId/quotations/:quotationId", requireWorkflowRole("sales"), async (req: BoardAuthRequest, res: Response) => {
  const card = await getRequest(req.params.cardId, req.params.boardId);
  if (!card) return res.status(404).json({ message: "Travel request not found" });
  if (!canEditCard(card, req.user || { id: String(req.userId || "") })) {
    return res.status(403).json({ message: "This case is read-only for you. Only its owner and the people they add can change it.", code: "CARD_READ_ONLY" });
  }
  const quotation = await Quotation.findOne({ _id: req.params.quotationId, card: card._id });
  if (!quotation) return res.status(404).json({ message: "Quotation not found" });

  if (quotation.status === "Accepted") {
    return res.status(409).json({ message: "Accepted quotations are locked; create a new version to make changes" });
  }

  const requestedStatus = req.body?.status;
  if (requestedStatus !== undefined) {
    const allowedTransitions: Record<string, string[]> = {
      Draft: ["Sent", "Rejected", "Expired"],
      Sent: ["Accepted", "Rejected", "Expired"],
    };
    if (!allowedTransitions[quotation.status]?.includes(String(requestedStatus))) {
      return res.status(400).json({ message: "Invalid quotation status transition" });
    }
    quotation.status = requestedStatus;
    if (requestedStatus === "Sent") quotation.sentAt = new Date();
    if (requestedStatus === "Accepted") quotation.acceptedAt = new Date();
  }

  if (quotation.status === "Draft") {
    if (req.body?.currency !== undefined) quotation.currency = String(req.body.currency).toUpperCase();
    if (req.body?.lines !== undefined) {
      // The cost of a line that follows a service always comes from that service, whatever the
      // client sent; only the sell price is the salesperson's to change.
      const services = await activeServices(card._id);
      quotation.lines = priceIncomingLines(Array.isArray(req.body.lines) ? req.body.lines : [], services) as any;
    }
    if (req.body?.notes !== undefined) quotation.notes = String(req.body.notes || "");
  }
  await quotation.save();
  if (requestedStatus === "Sent" || requestedStatus === "Accepted") {
    try {
      await writeAuditEvent({
        req,
        action: requestedStatus === "Sent" ? "quotation.sent" : "quotation.accepted",
        message: `Quotation v${quotation.version} marked ${String(requestedStatus).toLowerCase()}`,
        category: "sales",
        target: { _id: quotation._id, type: "quotation", label: `v${quotation.version}` },
        meta: { cardId: String(card._id), version: quotation.version },
      });
    } catch (error) {
      req.log?.error({ err: error }, "Failed to write quotation audit event");
    }
  }
  res.json(quotation);
});

router.post("/:cardId/quotations/:quotationId/convert-to-order", requireWorkflowRole("sales"), async (req: BoardAuthRequest, res: Response) => {
  try {
  const card = await getRequest(req.params.cardId, req.params.boardId);
  if (!card) return res.status(404).json({ message: "Travel request not found" });
  if (!canEditCard(card, req.user || { id: String(req.userId || "") })) {
    return res.status(403).json({ message: "This case is read-only for you. Only its owner and the people they add can change it.", code: "CARD_READ_ONLY" });
  }

  const quotation = await Quotation.findOne({ _id: req.params.quotationId, card: card._id });
  if (!quotation) return res.status(404).json({ message: "Quotation not found" });
  if (quotation.status !== "Accepted") {
    return res.status(409).json({ message: "Only an accepted quotation can be converted to a sale" });
  }

  const requestedCustomerId = String(req.body?.customerId || "");
  let customer = requestedCustomerId ? await CustomerProfile.findById(requestedCustomerId) : null;
  if (requestedCustomerId && !customer) {
    return res.status(404).json({ message: "Customer profile not found" });
  }
  if (!customer) {
    customer = await ensureCustomerProfileForCard(card, String(req.userId));
  }
  if (!customer) {
    return res.status(400).json({ message: "Could not resolve a client profile for this sale" });
  }

  const existingOrder = await Order.findOne({ sourceCardId: card._id });
  if (existingOrder) {
    if (String(existingOrder.ownerId) !== String(req.userId)) {
      return res.status(409).json({ message: "This travel request has already been converted to a sale" });
    }
    await ensureSupplierBookingRows(existingOrder, card);
    if (String(card.orderId || "") !== String(existingOrder._id)) {
      card.orderId = existingOrder._id;
      await card.save();
    }
    return res.json({ order: existingOrder, duplicate: true, customerId: String(existingOrder.customerId) });
  }

  const list = card.list as any;
  if (!card.reservationRef) {
    card.reservationRef = await nextReservationReference();
    await card.save();
  }
  // The sale is built from the accepted quote AND the services captured on the request.
  // Matching is by product type and total amount (see lib/orderItemMerge.ts), so a service that
  // is already priced in the quote is not billed twice.
  const travelServices = await TravelService.find({ card: card._id, status: { $ne: "Cancelled" } }).sort({ createdAt: 1 });
  const merged = mergeQuotationAndServices(
    quotation.lines.map((line) => ({
      serviceType: String(line.serviceType),
      description: line.description,
      quantity: Number(line.quantity || 1),
      netRate: Number(line.netRate || 0),
      sellingRate: Number(line.sellingRate || 0),
      supplierName: line.supplierName,
      serviceId: line.serviceId ? String(line.serviceId) : undefined,
    })),
    travelServices.map((service) => ({
      _id: service._id,
      type: String(service.type),
      title: String(service.title || ""),
      netCost: Number(service.netCost || 0),
      sellingPrice: Number(service.sellingPrice || 0),
      supplierName: service.supplierName,
    })),
    { quotationVersion: quotation.version, currency: quotation.currency }
  );
  const items = merged.items;
  const itemWarnings = merged.warnings;
  const saleSubtotal = items.reduce((sum, item) => sum + item.salePrice * item.quantity, 0);

  try {
    const order = await Order.create({
      orderNumber: await nextOrderNumber(),
      reservationRef: card.reservationRef,
      customerId: customer._id,
      customerNameSnapshot: String((customer as any).customerName || (customer as any).agencyName || ""),
      ownerId: req.userId,
      currency: quotation.currency,
      status: "draft",
      accountingStatus: "not_ready",
      saleSubtotal,
      supplierCost: calculateOrderSupplierCost(items),
      source: "accepted_quotation",
      sourceCardId: card._id,
      sourceQuotationId: quotation._id,
      sourceBoardId: req.params.boardId,
      sourceListId: list?._id || card.list,
      statusHistory: [{ status: "draft", reason: `Created from accepted quotation v${quotation.version}`, changedBy: req.userId, changedAt: new Date() }],
      items,
    });
    await ensureSupplierBookingRows(order, card);
    // Link the request to its sale so the case can show the order summary and jump to it.
    card.orderId = order._id;
    await card.save();

    try {
      await writeAuditEvent({
        req,
        action: "sale.created_from_quotation",
        message: `Created sale ${order.orderNumber} from quotation v${quotation.version}`,
        category: "sales",
        card: { id: card._id, title: card.title },
        target: { id: order._id, type: "order", label: order.orderNumber },
        meta: { quotationId: String(quotation._id), customerId: String(customer._id) },
      });
    } catch (error) {
      req.log?.error({ err: error }, "Failed to write quotation conversion audit event");
    }

    return res.status(201).json({ order, duplicate: false, customerId: String(customer._id), itemWarnings });
  } catch (error: any) {
    if (error?.code === 11000) {
      const duplicateOrder = await Order.findOne({ sourceCardId: card._id });
      if (duplicateOrder && String(duplicateOrder.ownerId) === String(req.userId)) {
        return res.json({ order: duplicateOrder, duplicate: true, itemWarnings: [] });
      }
      return res.status(409).json({ message: "This travel request has already been converted to a sale" });
    }
    req.log?.error({ err: error }, "Failed to convert quotation to order");
    return res.status(500).json({ message: "Unable to create sale from quotation" });
  }
  } catch (error: any) {
    req.log?.error({ err: error }, "Failed to read the request or quotation for a sale");
    return res.status(500).json({
      message: "Unable to create sale from quotation",
      code: "SALE_CREATE_FAILED",
    });
  }
});

export default router;
