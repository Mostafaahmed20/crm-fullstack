import { useState, useEffect, useRef } from "react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Card,
  Label,
  Attachment,
  Checklist,
  ChecklistItem,
  LABEL_COLORS,
  TRAVEL_TICKET_STATUSES,
  TRAVEL_PAYMENT_STATUSES,
  getLabelColor,
  getDueDateStatus,
  formatDueDate,
  getChecklistProgress,
  LabelColor,
  BoardRole,
  BoardMember,
  canEditCard,
  canDeleteCard,
  canComment,
  canManageCardMembers,
  orderApi,
  OrderCardSummary,
} from "@/lib/api";
import {
  X,
  CreditCard,
  AlignLeft,
  Tag,
  CheckSquare,
  Clock,
  Paperclip,
  Image,
  FileText,
  Archive,
  Copy,
  Trash2,
  Plus,
  User,
  Loader2,
  ExternalLink,
  MessageSquare,
  Pencil,
  ArrowRight,
  ChevronDown,
  Pin,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { callLink, cardDisplayTitle, whatsappLink } from "@/lib/cardTitle";
import { QuotationEditor } from "./QuotationEditor";
import { TravelServicesPanel } from "./TravelServicesPanel";
import { CaseDetailsDraft, CaseDetailsForm } from "@/features/cases/CaseDetailsForm";
import { buildCaseDetailsPayload } from "@/features/cases/caseDetailsPayload";
import { OrderCoveringSummary } from "@/features/orders/OrderCoveringSummary";

const API_BASE_URL = import.meta.env.VITE_API_URL || "";
const API_URL = API_BASE_URL;

function getAuthHeaders(): HeadersInit {
  const token = localStorage.getItem("token");
  return {
    "Content-Type": "application/json",
    ...(token && { Authorization: `Bearer ${token}` }),
  };
}

function resolveAttachmentUrl(url?: string) {
  const raw = String(url || "").trim();
  if (!raw) return "";
  if (
    raw.startsWith("http://") ||
    raw.startsWith("https://") ||
    raw.startsWith("//") ||
    raw.startsWith("data:") ||
    raw.startsWith("blob:")
  ) {
    return raw;
  }

  if (!API_BASE_URL) return raw;

  const normalizedBase = API_BASE_URL.endsWith("/") ? API_BASE_URL.slice(0, -1) : API_BASE_URL;
  const normalizedPath = raw.startsWith("/") ? raw : `/${raw}`;
  return `${normalizedBase}${normalizedPath}`;
}

interface ListOption {
  _id: string;
  title: string;
}

interface CardDetailModalProps {
  card: Card | null;
  isOpen: boolean;
  onClose: () => void;
  onUpdate: (updates: Partial<Card>) => Promise<void>;
  onDelete: () => Promise<void>;
  onMove?: (targetListId: string) => Promise<void>;
  onAddAttachment?: (file: File) => Promise<void>;
  onDeleteAttachment?: (attachmentId: string) => Promise<void>;
  onAddComment?: (text: string) => Promise<void>;
  onEditComment?: (commentId: string, text: string) => Promise<void>;
  onDeleteComment?: (commentId: string) => Promise<void>;
  currentUser?: { _id: string; username: string; email: string } | null;
  userRole?: BoardRole;
  listTitle: string;
  currentListId?: string;
  lists?: ListOption[];
  members?: BoardMember[];
  boardId?: string;
}

export function CardDetailModal({
  card,
  isOpen,
  onClose,
  onUpdate,
  onDelete,
  onMove,
  onAddAttachment,
  onDeleteAttachment,
  onAddComment,
  onEditComment,
  onDeleteComment,
  currentUser,
  userRole,
  listTitle,
  currentListId,
  lists = [],
  members = [],
  boardId,
}: CardDetailModalProps) {
  const [title, setTitle] = useState("");
  const [saleSummary, setSaleSummary] = useState<OrderCardSummary | null>(null);

  useEffect(() => {
    let active = true;
    if (!card?._id) {
      setSaleSummary(null);
      return;
    }
    orderApi
      .cardSummaries([card._id])
      .then((items) => {
        if (active) setSaleSummary(items[0] || null);
      })
      .catch(() => {
        if (active) setSaleSummary(null);
      });
    return () => {
      active = false;
    };
  }, [card?._id, card?.orderId]);
  const [description, setDescription] = useState("");
  const [requester, setRequester] = useState("");
  const [destination, setDestination] = useState("");
  const [bookingRef, setBookingRef] = useState("");
  const [agencyName, setAgencyName] = useState("");
  const [hotelName, setHotelName] = useState("");
  const [supplierName, setSupplierName] = useState("");
  const [supplierConfirmationNumber, setSupplierConfirmationNumber] = useState("");
  const [hotelConfirmationNumber, setHotelConfirmationNumber] = useState("");
  const [voucherNumber, setVoucherNumber] = useState("");
  const [checkInDate, setCheckInDate] = useState("");
  const [checkOutDate, setCheckOutDate] = useState("");
  const [arrivalDate, setArrivalDate] = useState("");
  const [ticketType, setTicketType] = useState("Booking request");
  const [ticketStatus, setTicketStatus] = useState("Requested");
  const [ticketPriority, setTicketPriority] = useState("Medium");
  const [ticketGroup, setTicketGroup] = useState("Operations");
  const [ticketAgent, setTicketAgent] = useState<string>("");
  const [ticketSource, setTicketSource] = useState("Chat");
  const [salesStage, setSalesStage] = useState("New");
  const [qualificationStatus, setQualificationStatus] = useState("Unqualified");
  const [leadNeed, setLeadNeed] = useState("");
  const [leadBudget, setLeadBudget] = useState(0);
  const [travelDates, setTravelDates] = useState("");
  const [lossReason, setLossReason] = useState("");
  const [followUpAt, setFollowUpAt] = useState("");
  const [followUpChannel, setFollowUpChannel] = useState("WhatsApp");
  const [followUpNote, setFollowUpNote] = useState("");
  const [followUpCompleted, setFollowUpCompleted] = useState(false);
  const [followUpEnabled, setFollowUpEnabled] = useState(false);
  const [accountingStatus, setAccountingStatus] = useState("Not ready");
  const [accountingReference, setAccountingReference] = useState("");
  const [accountingNotes, setAccountingNotes] = useState("");
  const [handoverStatus, setHandoverStatus] = useState<"Not set" | "Resolved in shift" | "Pending for next shift">("Not set");
  const [handoverSummary, setHandoverSummary] = useState("");
  const [handoverDone, setHandoverDone] = useState("");
  const [handoverPending, setHandoverPending] = useState("");
  const [handoverPendingState, setHandoverPendingState] = useState<"Yes" | "No">("No");
  const [handoverBlocker, setHandoverBlocker] = useState("");
  const [handoverNextAction, setHandoverNextAction] = useState("");
  const [handoverNextOwner, setHandoverNextOwner] = useState("");
  const [isEditingHandover, setIsEditingHandover] = useState(false);
  const [isSavingHandover, setIsSavingHandover] = useState(false);
  const [isSavingTicketFields, setIsSavingTicketFields] = useState(false);
  const [labels, setLabels] = useState<Label[]>([]);
  const [dueDate, setDueDate] = useState("");
  const [dueComplete, setDueComplete] = useState(false);
  const [checklists, setChecklists] = useState<Checklist[]>([]);
  const [cover, setCover] = useState("");
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  // Reading a case is open to the whole team; changing it belongs to its owner and whoever they add.
  const readOnly = Boolean(card && card.access && !card.access.canEdit);
  const canManageAccess = Boolean(card?.access?.canManageAccess);
  const [editors, setEditors] = useState<string[]>([]);
  const [accessDirectory, setAccessDirectory] = useState<Array<{ _id: string; username?: string; email?: string }>>([]);
  const [accessPick, setAccessPick] = useState("");
  const [accessBusy, setAccessBusy] = useState(false);

  useEffect(() => {
    if (!card) return;
    setEditors(((card.editors || []) as any[]).map((entry) => String(entry?.user || entry)));
  }, [card?._id, card?.editors]);

  useEffect(() => {
    if (!isOpen || !canManageAccess) return;
    let active = true;
    fetch(`${API_URL}/api/users/directory`, { headers: getAuthHeaders() })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error("Could not load teammates"))))
      .then((data) => { if (active) setAccessDirectory(Array.isArray(data?.users) ? data.users : []); })
      .catch(() => { if (active) setAccessDirectory([]); });
    return () => { active = false; };
  }, [isOpen, canManageAccess]);

  const changeEditor = async (userId: string, action: "add" | "remove") => {
    if (!card || !boardId || !currentListId) return;
    setAccessBusy(true);
    try {
      const response = await fetch(
        `${API_URL}/api/boards/${boardId}/lists/${currentListId}/cards/${card._id}/editors`,
        { method: "PUT", headers: getAuthHeaders(), body: JSON.stringify({ userId, action }) }
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.message || "Could not change the access");
      setEditors(Array.isArray(data?.editors) ? data.editors.map(String) : []);
      setAccessPick("");
      toast.success(action === "add" ? "Edit access granted" : "Edit access removed");
    } catch (error: any) {
      toast.error(error?.message || "Could not change the access");
    } finally {
      setAccessBusy(false);
    }
  };
  const [isEditingDescription, setIsEditingDescription] = useState(false);
  const [showLabelPicker, setShowLabelPicker] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showChecklistAdd, setShowChecklistAdd] = useState(false);
const [showMovePicker, setShowMovePicker] = useState(false);
const [isMoving, setIsMoving] = useState(false);
const [newChecklistTitle, setNewChecklistTitle] = useState("");
const [newItemTexts, setNewItemTexts] = useState<Record<string, string>>({});
const [isUploading, setIsUploading] = useState(false);
const [commentText, setCommentText] = useState("");
const [isSubmittingComment, setIsSubmittingComment] = useState(false);
const [copied, setCopied] = useState(false);
const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
const [editingCommentText, setEditingCommentText] = useState("");
const fileInputRef = useRef<HTMLInputElement>(null);
const activityFileInputRef = useRef<HTMLInputElement>(null);
const commentRef = useRef<HTMLTextAreaElement>(null);
  const [mentionQuery, setMentionQuery] = useState("");
  const [showMentionList, setShowMentionList] = useState(false);
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);
  const [showMemberPicker, setShowMemberPicker] = useState(false);
  const [isEditingTicketFields, setIsEditingTicketFields] = useState(false);
  const safeMembers = members.filter(
    (member): member is BoardMember & { user: NonNullable<BoardMember["user"]> } =>
      Boolean(member?.user?._id && member.user?.username)
  );

  useEffect(() => {
    if (card) {
      setTitle(card.title);
      setDescription(card.description || "");
      setRequester(card.requester || "");
      setDestination(card.destination || "");
      setBookingRef(card.bookingRef || "");
      setAgencyName(card.agencyName || "");
      setHotelName(card.hotelName || "");
      setSupplierName(card.supplierName || "");
      setSupplierConfirmationNumber(card.supplierConfirmationNumber || "");
      setHotelConfirmationNumber(card.hotelConfirmationNumber || "");
      setVoucherNumber(card.voucherNumber || "");
      setCheckInDate(card.checkInDate ? new Date(card.checkInDate).toISOString().split("T")[0] : "");
      setCheckOutDate(card.checkOutDate ? new Date(card.checkOutDate).toISOString().split("T")[0] : "");
      setArrivalDate(card.arrivalDate ? new Date(card.arrivalDate).toISOString().split("T")[0] : "");
      setTicketType(card.type || "Booking request");
      setTicketStatus(card.status || "Requested");
      setTicketPriority(card.priority || "Medium");
      setTicketGroup(card.group || "Operations");
      setTicketAgent(card.agent?._id || "");
      setTicketSource(card.source || "Chat");
      setSalesStage(card.salesStage || "New");
      setQualificationStatus(card.qualificationStatus || "Unqualified");
      setLeadNeed(card.leadNeed || "");
      setLeadBudget(Number(card.leadBudget || 0));
      setTravelDates(card.travelDates || "");
      setLossReason(card.lossReason || "");
      setFollowUpAt(card.followUpAt ? new Date(card.followUpAt).toISOString().slice(0, 16) : "");
      setFollowUpChannel(card.followUpChannel || "WhatsApp");
      setFollowUpNote(card.followUpNote || "");
      setFollowUpCompleted(Boolean(card.followUpCompleted));
      setFollowUpEnabled(Boolean(card.followUpAt || card.followUpNote || card.followUpCompleted));
      setAccountingStatus(card.accountingStatus || "Not ready");
      setAccountingReference(card.accountingReference || "");
      setAccountingNotes(card.accountingNotes || "");
      setHandoverStatus((card.handoverStatus as any) || "Not set");
      setHandoverSummary(card.handoverSummary || "");
      setHandoverDone(card.handoverDone || "");
      setHandoverPending(card.handoverPending || "");
      setHandoverPendingState((card.handoverPendingState as any) || "No");
      setHandoverBlocker(card.handoverBlocker || "");
      setHandoverNextAction(card.handoverNextAction || "");
      setHandoverNextOwner(
        typeof card.handoverNextOwner === "string"
          ? card.handoverNextOwner
          : card.handoverNextOwner?._id || ""
      );
      setIsEditingHandover(false);
      setLabels(card.labels || []);
      setDueDate(card.dueDate ? new Date(card.dueDate).toISOString().split("T")[0] : "");
      setDueComplete(card.dueComplete || false);
      setChecklists(card.checklists || []);
      setCover(card.cover || "");
      setSelectedMembers(
        (Array.isArray(card.members) ? card.members : [])
          .map((m) => m?._id)
          .filter((id): id is string => Boolean(id))
      );
      setIsEditingTicketFields(false);
    }
  }, [card]);

  // Paste image from clipboard (Ctrl+V)
  useEffect(() => {
    if (!isOpen || !onAddAttachment) return;

    const handlePaste = async (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;

      // DataTransferItemList isn't always iterable; normalize to array first
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          e.preventDefault();
          const file = item.getAsFile();
          if (!file) continue;

          // Give it a readable name with timestamp
          const ext = file.type.split("/")[1] || "png";
          const named = new File(
            [file],
            `pasted-image-${Date.now()}.${ext}`,
            { type: file.type }
          );

          setIsUploading(true);
          try {
            await onAddAttachment(named);
          } catch {
            // Error handled by parent
          } finally {
            setIsUploading(false);
          }
          break;
        }
      }
    };

    document.addEventListener("paste", handlePaste);
    return () => document.removeEventListener("paste", handlePaste);
  }, [isOpen, onAddAttachment]);

  if (!card) return null;

  const cardDeepLink = (() => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("card", card._id);
      return url.toString();
    } catch {
      return "";
    }
  })();

  const handleSaveTitle = async () => {
    if (title.trim() && title !== card.title) {
      await onUpdate({ title: title.trim(), subject: title.trim() });
    }
    setIsEditingTitle(false);
  };

  const handleSaveDescription = async () => {
    if (description !== card.description) {
      await onUpdate({ description });
    }
    setIsEditingDescription(false);
  };

  const handleTicketFieldUpdate = async (field: Partial<Card>) => {
    await onUpdate(field);
  };

  const customerNameReady = Boolean(requester.trim() || agencyName.trim());
  const clientNeedReady = Boolean(leadNeed.trim() || description.trim());

  const isTicketDirty = card ? (
    requester !== (card.requester || "") ||
    destination !== (card.destination || "") ||
    bookingRef !== (card.bookingRef || "") ||
    agencyName !== (card.agencyName || "") ||
    hotelName !== (card.hotelName || "") ||
    supplierName !== (card.supplierName || "") ||
    supplierConfirmationNumber !== (card.supplierConfirmationNumber || "") ||
    hotelConfirmationNumber !== (card.hotelConfirmationNumber || "") ||
    voucherNumber !== (card.voucherNumber || "") ||
    checkInDate !== (card.checkInDate ? new Date(card.checkInDate).toISOString().split("T")[0] : "") ||
    checkOutDate !== (card.checkOutDate ? new Date(card.checkOutDate).toISOString().split("T")[0] : "") ||
    arrivalDate !== (card.arrivalDate ? new Date(card.arrivalDate).toISOString().split("T")[0] : "") ||
    ticketSource !== (card.source || "Agency") ||
    ticketType !== (card.type || "Booking request") ||
    ticketStatus !== (card.status || "Requested") ||
    ticketPriority !== (card.priority || "Medium") ||
    ticketGroup !== (card.group || "Operations") ||
    ticketAgent !== (card.agent?._id || "") ||
    salesStage !== (card.salesStage || "New") ||
    qualificationStatus !== (card.qualificationStatus || "Unqualified") ||
    leadNeed !== (card.leadNeed || "") ||
    leadBudget !== Number(card.leadBudget || 0) ||
    travelDates !== (card.travelDates || "") ||
    lossReason !== (card.lossReason || "") ||
    (followUpEnabled ? followUpAt : "") !== (card.followUpAt ? new Date(card.followUpAt).toISOString().slice(0, 16) : "") ||
    followUpChannel !== (card.followUpChannel || "WhatsApp") ||
    followUpNote !== (card.followUpNote || "") ||
    followUpCompleted !== Boolean(card.followUpCompleted) ||
    accountingStatus !== (card.accountingStatus || "Not ready") ||
    accountingReference !== (card.accountingReference || "") ||
    accountingNotes !== (card.accountingNotes || "")
  ) : false;

  const isHandoverDirty = card ? (
    handoverStatus !== ((card.handoverStatus as any) || "Not set") ||
    handoverSummary !== (card.handoverSummary || "") ||
    handoverDone !== (card.handoverDone || "") ||
    handoverPending !== (card.handoverPending || "") ||
    handoverPendingState !== ((card.handoverPendingState as any) || "No") ||
    handoverBlocker !== (card.handoverBlocker || "") ||
    handoverNextAction !== (card.handoverNextAction || "") ||
    handoverNextOwner !== (
      typeof card.handoverNextOwner === "string"
        ? card.handoverNextOwner
        : card.handoverNextOwner?._id || ""
    )
  ) : false;

  const resetHandoverFromCard = () => {
    if (!card) return;
    setHandoverStatus((card.handoverStatus as any) || "Not set");
    setHandoverSummary(card.handoverSummary || "");
    setHandoverDone(card.handoverDone || "");
    setHandoverPending(card.handoverPending || "");
    setHandoverPendingState((card.handoverPendingState as any) || "No");
    setHandoverBlocker(card.handoverBlocker || "");
    setHandoverNextAction(card.handoverNextAction || "");
    setHandoverNextOwner(
      typeof card.handoverNextOwner === "string"
        ? card.handoverNextOwner
        : card.handoverNextOwner?._id || ""
    );
  };

  const handleSaveHandover = async () => {
    if (!card || !isHandoverDirty) return;
    setIsSavingHandover(true);
    try {
      await onUpdate({
        handoverStatus,
        handoverSummary,
        handoverDone,
        handoverPending,
        handoverPendingState,
        handoverBlocker,
        handoverNextAction,
        handoverNextOwner: handoverNextOwner || null,
      } as any);
      toast.success("Handover saved");
      setIsEditingHandover(false);
    } finally {
      setIsSavingHandover(false);
    }
  };

  const handleSaveTicketFields = async () => {
    if (!card || !isTicketDirty) return;
    setIsSavingTicketFields(true);
    try {
      await handleTicketFieldUpdate(buildCaseDetailsPayload({
        requester,
        destination,
        leadNeed,
        travelDates,
        leadBudget,
        salesStage,
        lossReason,
        agencyName,
        hotelName,
        supplierName,
        bookingRef,
        checkInDate,
        checkOutDate,
        arrivalDate,
        supplierConfirmationNumber,
        hotelConfirmationNumber,
        voucherNumber,
        ticketSource,
        qualificationStatus,
        ticketType,
        ticketPriority,
        ticketGroup,
        ticketAgent,
        followUpEnabled,
        followUpAt,
        followUpChannel,
        followUpNote,
        followUpCompleted,
        accountingStatus,
        accountingReference,
        accountingNotes,
      }) as any);
      toast.success("Ticket properties saved");
      setIsEditingTicketFields(false);
    } finally {
      setIsSavingTicketFields(false);
    }
  };

  const hasBookingCoreDetails = [
    requester,
    bookingRef,
    agencyName,
    hotelName,
    supplierName,
    supplierConfirmationNumber,
    hotelConfirmationNumber,
    voucherNumber,
    checkInDate,
    checkOutDate,
    arrivalDate,
  ].some((value) => String(value || "").trim().length > 0);

  const hasBookingWorkflowOverrides =
    ticketSource !== (card?.source || "Chat") ||
    ticketType !== "Booking request" ||
    ticketStatus !== "Requested" ||
    ticketPriority !== "Medium" ||
    ticketGroup !== "Operations" ||
    ticketAgent.trim().length > 0;

  const hasBookingDetails = hasBookingCoreDetails || hasBookingWorkflowOverrides;
  const hasHandoverDetails = [
    handoverSummary,
    handoverDone,
    handoverPending,
    handoverBlocker,
    handoverNextAction,
    handoverNextOwner,
  ].some((value) => String(value || "").trim().length > 0) || handoverStatus !== "Not set" || handoverPendingState === "Yes";

  const formatRequesterDisplay = (value: string) => {
    const trimmed = String(value || "").trim();
    if (!trimmed) return "-";
    if (trimmed.includes("@")) {
      const local = trimmed.split("@")[0] || "";
      return local.replace(/[._-]+/g, " ").trim() || trimmed;
    }
    return trimmed;
  };

  const resetTicketFieldsFromCard = () => {
    if (!card) return;
    setRequester(card.requester || "");
    setDestination(card.destination || "");
    setBookingRef(card.bookingRef || "");
    setAgencyName(card.agencyName || "");
    setHotelName(card.hotelName || "");
    setSupplierName(card.supplierName || "");
    setSupplierConfirmationNumber(card.supplierConfirmationNumber || "");
    setHotelConfirmationNumber(card.hotelConfirmationNumber || "");
    setVoucherNumber(card.voucherNumber || "");
    setCheckInDate(card.checkInDate ? new Date(card.checkInDate).toISOString().split("T")[0] : "");
    setCheckOutDate(card.checkOutDate ? new Date(card.checkOutDate).toISOString().split("T")[0] : "");
    setArrivalDate(card.arrivalDate ? new Date(card.arrivalDate).toISOString().split("T")[0] : "");
    setTicketSource(card.source || "Chat");
    setTicketType(card.type || "Booking request");
    setTicketStatus(card.status || "Requested");
    setTicketPriority(card.priority || "Medium");
    setTicketGroup(card.group || "Operations");
    setTicketAgent(card.agent?._id || "");
  };

  const handleDeleteTicketDetails = async () => {
    if (userRole !== "admin") {
      toast.error("Only board admins can delete booking details");
      return;
    }

    await onUpdate({
      requester: "",
      destination: "",
      bookingRef: "",
      agencyName: "",
      hotelName: "",
      supplierName: "",
      supplierConfirmationNumber: "",
      hotelConfirmationNumber: "",
      voucherNumber: "",
      checkInDate: null,
      checkOutDate: null,
      arrivalDate: null,
      source: "Agency",
      type: "Booking request",
      status: "Requested",
      priority: "Medium",
      group: "Operations",
      agent: null,
    } as any);
    resetTicketFieldsFromCard();
    setIsEditingTicketFields(false);
    toast.success("Booking details removed");
  };

  const handleArchiveCard = async () => {
    try {
      await onUpdate({ archived: true } as any);
      toast.success("Card archived");
      onClose();
    } catch (error: any) {
      toast.error(error?.message || "Failed to archive card");
    }
  };

  const handleToggleLabel = async (color: LabelColor) => {
    const existingIndex = labels.findIndex((l) => l.color === color);
    let newLabels: Label[];
    
    if (existingIndex >= 0) {
      newLabels = labels.filter((_, i) => i !== existingIndex);
    } else {
      newLabels = [...labels, { color, text: "" }];
    }
    
    setLabels(newLabels);
    await onUpdate({ labels: newLabels });
  };

  const toEndOfDayISO = (dateOnly: string) => {
    if (!dateOnly) return "";
    const [y, m, d] = dateOnly.split("-").map((v) => parseInt(v, 10));
    if (!y || !m || !d) return dateOnly;
    const local = new Date(y, m - 1, d, 23, 59, 59, 999);
    return local.toISOString();
  };

  const handleSaveDueDate = async () => {
    const dueValue = dueDate ? toEndOfDayISO(dueDate) : undefined;
    await onUpdate({ 
      dueDate: dueValue,
      dueComplete 
    });
    setShowDatePicker(false);
  };

  const handleToggleDueComplete = async () => {
    const newComplete = !dueComplete;
    setDueComplete(newComplete);
    await onUpdate({ dueComplete: newComplete });
  };

  const handleAddChecklist = async () => {
    if (!newChecklistTitle.trim()) return;
    
    const newChecklist: Checklist = {
      title: newChecklistTitle.trim(),
      items: [],
    };
    
    const newChecklists = [...checklists, newChecklist];
    setChecklists(newChecklists);
    await onUpdate({ checklists: newChecklists });
    setNewChecklistTitle("");
    setShowChecklistAdd(false);
  };

  const handleDeleteChecklist = async (index: number) => {
    const newChecklists = checklists.filter((_, i) => i !== index);
    setChecklists(newChecklists);
    await onUpdate({ checklists: newChecklists });
  };

  const handleAddChecklistItem = async (checklistIndex: number) => {
    const text = newItemTexts[checklistIndex];
    if (!text?.trim()) return;
    
    const newChecklists = [...checklists];
    newChecklists[checklistIndex].items.push({
      text: text.trim(),
      completed: false,
    });
    
    setChecklists(newChecklists);
    await onUpdate({ checklists: newChecklists });
    setNewItemTexts({ ...newItemTexts, [checklistIndex]: "" });
  };

  const handleToggleChecklistItem = async (checklistIndex: number, itemIndex: number) => {
    const newChecklists = [...checklists];
    newChecklists[checklistIndex].items[itemIndex].completed = 
      !newChecklists[checklistIndex].items[itemIndex].completed;
    
    setChecklists(newChecklists);
    await onUpdate({ checklists: newChecklists });
  };

  const handleDeleteChecklistItem = async (checklistIndex: number, itemIndex: number) => {
    const newChecklists = [...checklists];
    newChecklists[checklistIndex].items.splice(itemIndex, 1);
    
    setChecklists(newChecklists);
    await onUpdate({ checklists: newChecklists });
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onAddAttachment) return;

    setIsUploading(true);
    try {
      await onAddAttachment(file);
    } catch {
      // Error handled by parent
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleDeleteAttachment = async (attachmentId: string) => {
    if (!onDeleteAttachment) return;
    await onDeleteAttachment(attachmentId);
  };

  const handleAddComment = async () => {
    if (!commentText.trim() || !onAddComment) return;
    setIsSubmittingComment(true);
    try {
      await onAddComment(commentText.trim());
      setCommentText("");
      setShowMentionList(false);
      setMentionQuery("");
    } catch {
      // Error handled by parent
    } finally {
      setIsSubmittingComment(false);
    }
  };

  const toggleMember = async (userId: string) => {
    if (!canManageCardMembers(userRole)) return;
    const already = selectedMembers.includes(userId);
    const next = already
      ? selectedMembers.filter((id) => id !== userId)
      : [...selectedMembers, userId];
    setSelectedMembers(next);
    setShowMemberPicker(false);
    // onUpdate expects Partial<Card>; members in Card are BoardMember objects.
    // When updating we only send user ids; cast to satisfy type without widening the model.
    await onUpdate({ members: next } as any);
  };

  const updateMentionState = (value: string, caret: number) => {
    const beforeCaret = value.slice(0, caret);
    const match = beforeCaret.match(/@([A-Za-z0-9._-]{0,30})$/);
    if (match) {
      setMentionQuery(match[1]);
      setShowMentionList(true);
    } else {
      setShowMentionList(false);
      setMentionQuery("");
    }
  };

  const handleCommentChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setCommentText(val);
    updateMentionState(val, e.target.selectionStart || val.length);
  };

  const insertMention = (username: string) => {
    if (!commentRef.current) return;
    const caret = commentRef.current.selectionStart || commentText.length;
    const before = commentText.slice(0, caret);
    const after = commentText.slice(caret);
    const match = before.match(/@([A-Za-z0-9._-]{0,30})$/);
    if (!match) return;
    const start = match.index ?? (before.length - match[0].length);
    const newText = before.slice(0, start) + `@${username} ` + after;
    setCommentText(newText);
    setShowMentionList(false);
    setMentionQuery("");
    // place caret after inserted mention
    const newCaret = start + username.length + 2;
    requestAnimationFrame(() => {
      if (commentRef.current) {
        commentRef.current.focus();
        commentRef.current.selectionStart = newCaret;
        commentRef.current.selectionEnd = newCaret;
      }
    });
  };

  const handleEditComment = async (commentId: string) => {
    if (!editingCommentText.trim() || !onEditComment) return;
    try {
      await onEditComment(commentId, editingCommentText.trim());
      setEditingCommentId(null);
      setEditingCommentText("");
    } catch {
      // Error handled by parent
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!onDeleteComment) return;
    await onDeleteComment(commentId);
  };

  const handleActivityFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onAddAttachment) return;

    setIsUploading(true);
    try {
      await onAddAttachment(file);
    } catch {
      // Error handled by parent
    } finally {
      setIsUploading(false);
      if (activityFileInputRef.current) activityFileInputRef.current.value = "";
    }
  };

  const getRelativeTime = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return "just now";
    if (diffMins < 60) return `${diffMins} minute${diffMins > 1 ? "s" : ""} ago`;
    if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? "s" : ""} ago`;
    if (diffDays < 30) return `${diffDays} day${diffDays > 1 ? "s" : ""} ago`;
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  };

  const isImageType = (type: string) => type.startsWith("image/");

  const dueStatus = dueDate ? getDueDateStatus(dueDate, dueComplete) : null;
  const checklistProgress = checklists.length > 0 ? getChecklistProgress(checklists) : null;
  const assignedAgentName =
    safeMembers.find((m) => m.user._id === ticketAgent)?.user.username || "Unassigned";
  const headerBadges: Array<{ key: string; label: string; value: string; className: string }> = [
    {
      key: "status",
      label: "Stage",
      value: salesStage || "New",
      className: "border-[#CFE0FF] bg-[#EAF2FF] text-[#1E5ED8]",
    },
    {
      key: "priority",
      label: "Priority",
      value: ticketPriority || "Not set",
      className: "border-[#F7D8A8] bg-[#FFF6E8] text-[#A16207]",
    },
    {
      key: "source",
      label: "Source",
      value: ticketSource || "Not set",
      className: "border-[#D9E5F4] bg-white text-[#486581]",
    },
  ];

  if (dueDate) {
    headerBadges.push({
      key: "due",
      label: dueComplete ? "Completed" : "Due",
      value: formatDueDate(dueDate),
      className:
        dueStatus === "overdue"
          ? "border-[#F7C6C6] bg-[#FFF1F1] text-[#B91C1C]"
          : dueStatus === "soon"
            ? "border-[#F8D7A8] bg-[#FFF7E8] text-[#B45309]"
            : dueComplete
              ? "border-[#BFE7D1] bg-[#EFFCF4] text-[#047857]"
              : "border-[#D9E5F4] bg-white text-[#486581]",
    });
  }

  if (checklistProgress) {
    headerBadges.push({
      key: "checklist",
      label: "Checklist",
      value: `${checklistProgress.completed}/${checklistProgress.total}`,
      className: "border-[#D4E6F7] bg-[#F4FBFF] text-[#0F5B7A]",
    });
  }

  if (card.pinned) {
    headerBadges.push({
      key: "pinned",
      label: "Pinned",
      value: "On board",
      className: "border-[#DDD6FE] bg-[#F5F3FF] text-[#6D28D9]",
    });
  }

  // One place that maps a form field name to its state setter, so the form component
  // does not need thirty props.
  const caseFieldSetters: Record<keyof CaseDetailsDraft, (value: unknown) => void> = {
    requester: (value: unknown) => setRequester(value as never),
    destination: (value: unknown) => setDestination(value as never),
    leadNeed: (value: unknown) => setLeadNeed(value as never),
    travelDates: (value: unknown) => setTravelDates(value as never),
    leadBudget: (value: unknown) => setLeadBudget(value as never),
    salesStage: (value: unknown) => setSalesStage(value as never),
    lossReason: (value: unknown) => setLossReason(value as never),
    agencyName: (value: unknown) => setAgencyName(value as never),
    hotelName: (value: unknown) => setHotelName(value as never),
    supplierName: (value: unknown) => setSupplierName(value as never),
    bookingRef: (value: unknown) => setBookingRef(value as never),
    checkInDate: (value: unknown) => setCheckInDate(value as never),
    checkOutDate: (value: unknown) => setCheckOutDate(value as never),
    arrivalDate: (value: unknown) => setArrivalDate(value as never),
    supplierConfirmationNumber: (value: unknown) => setSupplierConfirmationNumber(value as never),
    hotelConfirmationNumber: (value: unknown) => setHotelConfirmationNumber(value as never),
    voucherNumber: (value: unknown) => setVoucherNumber(value as never),
    ticketSource: (value: unknown) => setTicketSource(value as never),
    qualificationStatus: (value: unknown) => setQualificationStatus(value as never),
    ticketType: (value: unknown) => setTicketType(value as never),
    ticketPriority: (value: unknown) => setTicketPriority(value as never),
    ticketGroup: (value: unknown) => setTicketGroup(value as never),
    ticketAgent: (value: unknown) => setTicketAgent(value as never),
    followUpEnabled: (value: unknown) => setFollowUpEnabled(value as never),
    followUpAt: (value: unknown) => setFollowUpAt(value as never),
    followUpChannel: (value: unknown) => setFollowUpChannel(value as never),
    followUpNote: (value: unknown) => setFollowUpNote(value as never),
    followUpCompleted: (value: unknown) => setFollowUpCompleted(value as never),
    accountingStatus: (value: unknown) => setAccountingStatus(value as never),
    accountingReference: (value: unknown) => setAccountingReference(value as never),
    accountingNotes: (value: unknown) => setAccountingNotes(value as never),
  };

  // Money on the case is the sale's. Without a sale there is nothing to show.
  const salePaymentLabel = card?.sale
    ? ({
        unpaid: "Unpaid",
        pending_verification: "Pending verification",
        partially_paid: "Partially paid",
        paid: "Paid",
      } as Record<string, string>)[card.sale.paymentStatus] || card.sale.paymentStatus
    : "No sale yet";

  const bookingGroups = [
    {
      title: "Guest & Booking",
      items: [
        { label: "Requester", value: formatRequesterDisplay(requester) },
        { label: "Booking Ref", value: bookingRef || "-" },
        { label: "Agency", value: agencyName || "-" },
        { label: "Hotel", value: hotelName || "-" },
        { label: "Supplier", value: supplierName || "-" },
      ],
    },
    {
      title: "Workflow",
      items: [
        { label: "Type", value: ticketType || "-" },
        { label: "Stage", value: salesStage || "-" },
        { label: "Priority", value: ticketPriority || "-" },
        { label: "Group", value: ticketGroup || "-" },
        { label: "Agent", value: assignedAgentName },
        { label: "Source", value: ticketSource || "-" },
        { label: "Payment", value: salePaymentLabel },
      ],
    },
    {
      title: "Dates & Confirmations",
      items: [
        { label: "Check-in", value: checkInDate || "-" },
        { label: "Check-out", value: checkOutDate || "-" },
        { label: "Arrival", value: arrivalDate || "-" },
        { label: "Supplier Conf.", value: supplierConfirmationNumber || "-" },
        { label: "Hotel Conf.", value: hotelConfirmationNumber || "-" },
        { label: "Voucher", value: voucherNumber || "-" },
      ],
    },
  ];
  // Only filled fields are worth showing; a wall of "-" made the card unreadable.
  const bookingDetailItems = bookingGroups.flatMap((group) =>
    group.items
      .filter((item) => String(item.value || "").trim() && String(item.value).trim() !== "-")
      .map((item) => ({
        ...item,
        group: group.title,
      }))
  );

  const sidebarButtonClass =
    "flex w-full items-center gap-3 rounded-[18px] border border-transparent bg-[#F3F7FD] px-3.5 py-3 text-left text-sm font-medium text-[#14324B] transition hover:border-[#D8E6FB] hover:bg-white";
  const sidebarPanelClass =
    "rounded-[24px] border border-[#D9E5F4] bg-[linear-gradient(180deg,#FFFFFF_0%,#F8FBFF_100%)] p-4 shadow-[0_18px_38px_rgba(15,23,42,0.06)]";
  const sidebarPopoverClass =
    "mt-3 rounded-[20px] border border-[#D8E6F6] bg-white p-3 shadow-[0_18px_40px_rgba(15,23,42,0.08)]";

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="flex max-h-[92vh] w-[calc(100vw-1rem)] max-w-[1180px] flex-col gap-0 overflow-hidden rounded-[24px] border border-[#D9E5F4] bg-[linear-gradient(180deg,#F7FAFE_0%,#EEF4FC_100%)] p-0 shadow-[0_36px_90px_rgba(15,23,42,0.22)] sm:w-[calc(100vw-1.5rem)] sm:max-w-[760px] sm:rounded-[32px]"
      >
        {/* Cover */}
        {cover && (
          <div 
            className="h-32 bg-cover bg-center"
            style={{ backgroundImage: `url(${cover})` }}
          />
        )}

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="grid min-h-0 grid-cols-1">
          {/* Main Content */}
          <div className="min-w-0 overflow-x-hidden bg-[linear-gradient(180deg,#FFFFFF_0%,#FBFDFF_100%)] p-4 sm:p-5 xl:p-6">
            {/* Header */}
            <div className="mb-5 rounded-[24px] border border-[#DCE6F5] bg-[linear-gradient(135deg,#FFFFFF_0%,#F5F9FF_100%)] p-4 shadow-[0_24px_55px_rgba(15,23,42,0.06)] sm:rounded-[28px] sm:p-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex items-start gap-3 sm:gap-4">
                    <div className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-[18px] bg-[linear-gradient(135deg,#2063E9_0%,#17B897_100%)] text-white shadow-[0_18px_30px_rgba(32,99,233,0.22)]">
                      <CreditCard className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="mb-2 flex flex-wrap items-center gap-2">
                        <span className="rounded-full border border-[#D9E5F4] bg-white px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#486581]">
                          {listTitle}
                        </span>
                        <span className="rounded-full bg-[#ECFDF5] px-3 py-1 text-[11px] font-semibold text-[#047857]">
                          {selectedMembers.length} member{selectedMembers.length === 1 ? "" : "s"}
                        </span>
                      </div>
                      {isEditingTitle ? (
                        <Input
                          value={title}
                          onChange={(e) => setTitle(e.target.value)}
                          onBlur={handleSaveTitle}
                          onKeyDown={(e) => e.key === "Enter" && handleSaveTitle()}
                          className="h-12 rounded-2xl border-[#D9E5F4] bg-white text-lg font-semibold sm:text-xl"
                          autoFocus
                        />
                      ) : (
                        <h2
                          className={cn(
                            "-mx-2 rounded-2xl px-3 py-2 text-xl font-semibold tracking-tight text-[#0F172A] sm:text-2xl",
                            canEditCard(userRole) && "cursor-pointer hover:bg-white/80"
                          )}
                          onClick={() => !readOnly && canEditCard(userRole) && setIsEditingTitle(true)}
                        >
                          {cardDisplayTitle(card as any)}
                        </h2>
                      )}
                      <p className="mt-1 text-sm text-[#5A7184]">
                        In list <span className="font-semibold text-[#14324B]">{listTitle}</span>
                        {card?.title && cardDisplayTitle(card as any) !== card.title ? (
                          <span className="text-[#829AB1]"> · request: {card.title}</span>
                        ) : null}
                      </p>
                      {readOnly && (
                        <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                          قراءة فقط — الصلاحية عند صاحب الكيس
                        </div>
                      )}
                      {canManageAccess && (
                        <div className="mt-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
                          <div className="text-[11px] font-semibold text-[#334155]">Who can edit this case</div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <span className="rounded-full bg-[#EEF2FF] px-2 py-0.5 text-[11px] font-medium text-[#3730A3]">
                              {currentUser?.username || "Owner"} (owner)
                            </span>
                            {editors.map((id) => {
                              const person = accessDirectory.find((entry) => entry._id === id);
                              return (
                                <span key={id} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700">
                                  {person?.username || person?.email || id}
                                  <button
                                    type="button"
                                    className="text-slate-400 hover:text-red-600"
                                    disabled={accessBusy}
                                    onClick={() => void changeEditor(id, "remove")}
                                    title="Remove edit access"
                                  >
                                    ×
                                  </button>
                                </span>
                              );
                            })}
                          </div>
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <select
                              value={accessPick}
                              onChange={(event) => setAccessPick(event.target.value)}
                              className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700"
                              aria-label="Teammate to allow editing"
                            >
                              <option value="">{accessDirectory.length ? "Give a teammate edit access" : "No teammates found"}</option>
                              {accessDirectory
                                .filter((entry) => !editors.includes(entry._id))
                                .map((entry) => (
                                  <option key={entry._id} value={entry._id}>{entry.username || entry.email}</option>
                                ))}
                            </select>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-8"
                              disabled={!accessPick || accessBusy}
                              onClick={() => void changeEditor(accessPick, "add")}
                            >
                              Allow
                            </Button>
                          </div>
                        </div>
                      )}
                      {card?.customerPhone ? (
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                          <span dir="ltr" className="rounded-full bg-[#F1F5F9] px-3 py-1 font-medium text-[#334155]">{card.customerPhone}</span>
                          <a href={whatsappLink(card.customerPhone)} target="_blank" rel="noreferrer" className="rounded-full border border-[#D9E5F4] bg-white px-3 py-1 font-semibold text-[#0F8A5F] hover:bg-[#F0FDF4]">WhatsApp</a>
                          <a href={callLink(card.customerPhone)} className="rounded-full border border-[#D9E5F4] bg-white px-3 py-1 font-semibold text-[#2063E9] hover:bg-[#F6FAFF]">Call</a>
                        </div>
                      ) : null}
                    </div>
                  </div>

                  <div className="mt-3 rounded-2xl border border-[#DCE6F5] bg-white/70 px-4 py-3">
                    {saleSummary ? (
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#486581]">
                        <span className="font-semibold text-[#102A43]">{saleSummary.orderNumber}</span>
                        <span>{saleSummary.servicesCount} service{saleSummary.servicesCount === 1 ? "" : "s"}</span>
                        <span>Total {Number(saleSummary.servicesTotal || 0).toFixed(2)} {saleSummary.currency}</span>
                        <span className="text-emerald-700">Paid {Number(saleSummary.paid || 0).toFixed(2)}</span>
                        <span className={saleSummary.balance > 0 ? "font-medium text-amber-700" : "text-slate-500"}>
                          Left {Number(saleSummary.balance || 0).toFixed(2)}
                        </span>
                        {saleSummary.nextPaymentDueAt && (
                          <span>Next payment by {new Date(saleSummary.nextPaymentDueAt).toLocaleDateString()}</span>
                        )}
                        <a
                          href={`/orders?orderId=${saleSummary.orderId}`}
                          className="font-medium text-[#2063E9] hover:underline"
                        >
                          Open sale in Orders
                        </a>
                      </div>
                    ) : (
                      <div className="text-xs text-[#6B7C93]">No sale yet — create the sale from the quote below.</div>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2">
                    {headerBadges.map((badge) => (
                      <div
                        key={badge.key}
                        className={cn(
                          "rounded-full border px-3 py-1.5 text-xs font-semibold shadow-sm",
                          badge.className
                        )}
                      >
                        <span className="mr-1.5 opacity-70">{badge.label}</span>
                        <span>{badge.value}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 lg:max-w-[320px] lg:justify-end">
                  {cardDeepLink && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-10 rounded-2xl border border-[#D9E5F4] bg-white px-4 text-[#486581] hover:bg-[#F6FAFF]"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(cardDeepLink);
                          setCopied(true);
                          setTimeout(() => setCopied(false), 1500);
                          toast.success("Card link copied");
                        } catch {
                          toast.error("Failed to copy link");
                        }
                      }}
                    >
                      <Copy className="mr-2 h-4 w-4 shrink-0" />
                      {copied ? "Copied" : "Copy link"}
                    </Button>
                  )}
                  {canEditCard(userRole) && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onUpdate({ pinned: !card.pinned })}
                      className="h-10 rounded-2xl border border-[#D9E5F4] bg-white px-4 text-[#486581] hover:bg-[#F6FAFF]"
                    >
                      <Pin className={cn("mr-2 h-4 w-4 shrink-0", card.pinned && "text-indigo-600")} />
                      {card.pinned ? "Unpin" : "Pin"}
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={onClose}
                    className="h-10 w-10 rounded-2xl border border-[#D9E5F4] bg-white p-0 text-[#486581] hover:bg-[#F6FAFF]"
                  >
                    <X className="h-5 w-5" />
                  </Button>
                </div>
              </div>
            </div>

            {/* Members */}
            <div className="mb-5 rounded-[26px] border border-[#DCE6F5] bg-white p-5 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#6B7C93]">Members</h3>
                  <p className="mt-1 text-sm text-[#5A7184]">Keep ownership clear for this request.</p>
                </div>
                {canManageCardMembers(userRole) && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-10 rounded-2xl border border-[#D9E5F4] bg-white px-4 text-[#486581] hover:bg-[#F6FAFF]"
                    onClick={() => setShowMemberPicker((p) => !p)}
                  >
                    <Plus className="mr-2 h-4 w-4" />
                    Add member
                  </Button>
                )}
              </div>

              <div className="flex flex-wrap gap-3">
                {selectedMembers.length === 0 && (
                  <div className="rounded-2xl border border-dashed border-[#D4E0F1] bg-[#F8FBFF] px-4 py-3 text-sm text-[#6B7C93]">
                    No members assigned yet.
                  </div>
                )}
                {selectedMembers.map((id) => {
                  const member = safeMembers.find((m) => m.user._id === id);
                  if (!member) return null;
                  return (
                    <button
                      key={id}
                    className="flex w-full items-center gap-3 rounded-[20px] border border-[#DCE6F5] bg-[#F8FBFF] px-3 py-2 text-left shadow-sm transition hover:border-[#BDD4F7] hover:bg-white sm:w-auto"
                      title={
                        canManageCardMembers(userRole)
                          ? `${member.user.username} (Click to remove)`
                          : member.user.username
                      }
                      onClick={() => toggleMember(id)}
                      disabled={!canManageCardMembers(userRole)}
                    >
                      <span className="member-avatar border border-white/60">
                        {member.user.username.charAt(0).toUpperCase()}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-[#14324B]">
                          {member.user.username}
                        </span>
                        <span className="block truncate text-xs text-[#6B7C93]">
                          {member.user.email}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>

              {showMemberPicker && canManageCardMembers(userRole) && safeMembers.length > 0 && (
                <div className="mt-4 max-h-56 overflow-y-auto rounded-[20px] border border-[#D9E5F4] bg-[#FBFDFF] shadow-[0_18px_40px_rgba(15,23,42,0.08)]">
                  {safeMembers.map((m) => {
                    const checked = selectedMembers.includes(m.user._id);
                    return (
                      <label
                        key={m.user._id}
                        className="flex cursor-pointer items-center gap-3 border-b border-[#EEF3FA] px-4 py-3 last:border-b-0 hover:bg-white"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleMember(m.user._id)}
                        />
                        <div className="member-avatar">{m.user.username.charAt(0).toUpperCase()}</div>
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold text-[#0F172A]">
                            {m.user.username}
                          </div>
                          <div className="truncate text-xs text-[#64748B]">{m.user.email}</div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Ticket Properties */}
            <div className="mb-6 rounded-[26px] border border-[#DCE6F5] bg-[linear-gradient(180deg,#FFFFFF_0%,#F7FAFE_100%)] p-5 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#6B7C93]">Booking Details</h3>
                  <p className="mt-1 text-sm text-[#5A7184]">
                    Customer context, workflow state, and operational references.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {!hasBookingDetails && !isEditingTicketFields && (
                    <Button size="sm" variant="outline" className="rounded-2xl" disabled={readOnly} onClick={() => setIsEditingTicketFields(true)}>
                      <Plus className="mr-1 h-4 w-4" />
                      Add
                    </Button>
                  )}
                  {hasBookingDetails && !isEditingTicketFields && (
                    <>
                      <Button size="sm" variant="outline" className="rounded-2xl" disabled={readOnly} onClick={() => setIsEditingTicketFields(true)}>
                        Edit
                      </Button>
                      {userRole === "admin" && (
                        <Button size="sm" variant="ghost" className="rounded-2xl text-red-600 hover:bg-red-50" disabled={readOnly} onClick={handleDeleteTicketDetails}>
                          Delete
                        </Button>
                      )}
                    </>
                  )}
                </div>
              </div>

              {!isEditingTicketFields && hasBookingDetails && (
                <>
                  <div className="mb-4 flex flex-wrap gap-2">
                    <span className="rounded-full border border-[#CFE0FF] bg-[#EAF2FF] px-3 py-1 text-xs font-semibold text-[#1E5ED8]">
                      {ticketStatus || "Not set"}
                    </span>
                    <span className="rounded-full border border-[#F7D8A8] bg-[#FFF6E8] px-3 py-1 text-xs font-semibold text-[#A16207]">
                      {ticketPriority || "Not set"}
                    </span>
                    <span className="rounded-full border border-[#D9E5F4] bg-white px-3 py-1 text-xs font-semibold text-[#486581]">
                      {ticketType || "Not set"}
                    </span>
                    <span className="rounded-full border border-[#D9E5F4] bg-white px-3 py-1 text-xs font-semibold text-[#486581]">
                      Agent: {assignedAgentName}
                    </span>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-2">
                    {bookingDetailItems.map((item) => (
                      <div
                        key={`${item.group}-${item.label}`}
                        className="rounded-[18px] border border-[#E3ECF8] bg-white/95 px-4 py-3 shadow-[0_10px_24px_rgba(15,23,42,0.04)]"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7B8AA0]">
                            {item.label}
                          </div>
                          <div className="rounded-full bg-[#F4F8FF] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#7B8AA0]">
                            {item.group}
                          </div>
                        </div>
                        <div
                          className={cn(
                            "mt-2 break-words text-sm font-semibold leading-6 text-[#14324B]",
                            item.value === "-" && "font-medium text-[#7B8AA0]"
                          )}
                        >
                          {item.value}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {!hasBookingDetails && !isEditingTicketFields && (
                <div className="rounded-[22px] border border-dashed border-[#C7D8EE] bg-[#FBFDFF] p-5 text-sm text-[#6B7C93]">
                  No booking details yet.
                </div>
              )}

          {isEditingTicketFields && (
            <CaseDetailsForm
              values={{
      requester,
      destination,
      leadNeed,
      travelDates,
      leadBudget,
      salesStage,
      lossReason,
      agencyName,
      hotelName,
      supplierName,
      bookingRef,
      checkInDate,
      checkOutDate,
      arrivalDate,
      supplierConfirmationNumber,
      hotelConfirmationNumber,
      voucherNumber,
      ticketSource,
      qualificationStatus,
      ticketType,
      ticketPriority,
      ticketGroup,
      ticketAgent,
      followUpEnabled,
      followUpAt,
      followUpChannel,
      followUpNote,
      followUpCompleted,
      accountingStatus,
      accountingReference,
      accountingNotes,
              }}
              setField={(key, value) => caseFieldSetters[key](value)}
              members={safeMembers.map((m) => ({ id: m.user._id, name: m.user.username }))}
              customerNameReady={customerNameReady}
              clientNeedReady={clientNeedReady}
              canSave={isTicketDirty}
              isSaving={isSavingTicketFields}
              onSave={handleSaveTicketFields}
              onCancel={() => {
                resetTicketFieldsFromCard();
                setIsEditingTicketFields(false);
              }}
            />
          )}
        </div>

        {/* Shift Handover */}
        <div className="mb-6">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs font-semibold text-[#475569]">Shift Handover</h3>
            <div className="flex items-center gap-2">
              {!isEditingHandover && (
                <Button size="sm" variant="outline" onClick={() => setIsEditingHandover(true)}>
                  {hasHandoverDetails ? "Edit" : "Add"}
                </Button>
              )}
            </div>
          </div>

          {!isEditingHandover && hasHandoverDetails && (
            <div className="rounded-[22px] border border-[#D9E5F4] bg-[#F8FBFF] p-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
                <div><span className="font-semibold text-slate-500">Status:</span> {handoverStatus}</div>
                <div>
                  <span className="font-semibold text-slate-500">Next owner:</span>{" "}
                  {safeMembers.find((m) => m.user._id === handoverNextOwner)?.user.username || "Unassigned"}
                </div>
                <div><span className="font-semibold text-slate-500">Pending:</span> {handoverPendingState}</div>
                <div className="sm:col-span-2"><span className="font-semibold text-slate-500">Summary:</span> {handoverSummary || "-"}</div>
                <div className="sm:col-span-2"><span className="font-semibold text-slate-500">Done in shift:</span> {handoverDone || "-"}</div>
                <div className="sm:col-span-2"><span className="font-semibold text-slate-500">Pending details:</span> {handoverPending || "-"}</div>
                <div className="sm:col-span-2"><span className="font-semibold text-slate-500">Blocker:</span> {handoverBlocker || "-"}</div>
                <div className="sm:col-span-2"><span className="font-semibold text-slate-500">Next action:</span> {handoverNextAction || "-"}</div>
                <div className="sm:col-span-2">
                  <span className="font-semibold text-slate-500">Reminders:</span>{" "}
                  {Number(card.handoverReminderCount || 0)} sent
                  {card.handoverReminderSentAt
                    ? ` - Last ${new Date(card.handoverReminderSentAt).toLocaleString()}`
                    : " - Not sent yet"}
                </div>
              </div>
            </div>
          )}

          {!hasHandoverDetails && !isEditingHandover && (
            <div className="rounded-[22px] border border-dashed border-[#C7D8EE] bg-white p-4 text-sm text-[#6B7C93]">
              No handover details yet.
            </div>
          )}

          {isEditingHandover && (
            <div className="grid grid-cols-1 gap-3 rounded-[22px] border border-[#D9E5F4] bg-[#F8FBFF] p-4 md:grid-cols-2">
              <div>
                <label className="text-xs font-semibold text-[#64748B]">Handover status</label>
                <select value={handoverStatus} onChange={(e) => setHandoverStatus(e.target.value as any)} className="mt-1 h-11 w-full rounded-2xl border border-[#D9E5F4] bg-white px-4 text-sm text-[#102A43]">
                  {["Not set", "Resolved in shift", "Pending for next shift"].map((option) => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-[#64748B]">Next owner</label>
                <select value={handoverNextOwner} onChange={(e) => setHandoverNextOwner(e.target.value)} className="mt-1 h-11 w-full rounded-2xl border border-[#D9E5F4] bg-white px-4 text-sm text-[#102A43]">
                  <option value="">Unassigned</option>
                  {safeMembers.map((m) =>
                    m.user ? (
                      <option key={m.user._id} value={m.user._id}>
                        {m.user.username}
                      </option>
                    ) : null
                  )}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-[#64748B]">Pending</label>
                <select value={handoverPendingState} onChange={(e) => setHandoverPendingState(e.target.value as "Yes" | "No")} className="mt-1 h-11 w-full rounded-2xl border border-[#D9E5F4] bg-white px-4 text-sm text-[#102A43]">
                  <option value="No">No</option>
                  <option value="Yes">Yes</option>
                </select>
              </div>
              <div className="md:col-span-2">
                <label className="text-xs font-semibold text-[#64748B]">Summary</label>
                <Textarea value={handoverSummary} onChange={(e) => setHandoverSummary(e.target.value)} className="mt-1 min-h-[70px]" placeholder="Case summary for next shift" />
              </div>
              <div className="md:col-span-2">
                <label className="text-xs font-semibold text-[#64748B]">Done in shift</label>
                <Textarea value={handoverDone} onChange={(e) => setHandoverDone(e.target.value)} className="mt-1 min-h-[70px]" placeholder="What was completed" />
              </div>
              <div className="md:col-span-2">
                <label className="text-xs font-semibold text-[#64748B]">Pending details</label>
                <Textarea value={handoverPending} onChange={(e) => setHandoverPending(e.target.value)} className="mt-1 min-h-[70px]" placeholder="What is still pending" />
              </div>
              <div className="md:col-span-2">
                <label className="text-xs font-semibold text-[#64748B]">Blocker</label>
                <Textarea value={handoverBlocker} onChange={(e) => setHandoverBlocker(e.target.value)} className="mt-1 min-h-[70px]" placeholder="Waiting reason/blocker" />
              </div>
              <div className="md:col-span-2">
                <label className="text-xs font-semibold text-[#64748B]">Next action</label>
                <Textarea value={handoverNextAction} onChange={(e) => setHandoverNextAction(e.target.value)} className="mt-1 min-h-[70px]" placeholder="Exact next step" />
              </div>
              <div className="md:col-span-2 flex items-center justify-end gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    resetHandoverFromCard();
                    setIsEditingHandover(false);
                  }}
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  onClick={handleSaveHandover}
                  disabled={!isHandoverDirty || isSavingHandover}
                  className="rounded-2xl bg-[#2063E9] px-4 text-white hover:bg-[#164FC0]"
                >
                  {isSavingHandover ? "Saving..." : "Save Handover"}
                </Button>
              </div>
            </div>
          )}
        </div>

        {boardId && card && <TravelServicesPanel boardId={boardId} requestId={card._id} />}
        {boardId && card && <QuotationEditor boardId={boardId} requestId={card._id} />}

        {/* Covering, supplier cost and margin belong to the sale. A case with no sale has none. */}
        {card?.orderId ? (
          <OrderCoveringSummary orderId={String(card.orderId)} />
        ) : (
          <div className="mb-6 rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-3 py-2.5 text-[11px] text-[#64748B]">
            Covering, supplier cost and margin live on the sale. They appear here once this case has one.
          </div>
        )}

        {/* Labels */}
        {labels.length > 0 && (
          <div className="mb-4">
            <h3 className="text-xs font-semibold text-[#475569] mb-2">Labels</h3>
            <div className="flex flex-wrap gap-1">
                  {labels.map((label, index) => {
                    const labelColor = getLabelColor(label.color);
                    return (
                      <div
                        key={index}
                        className="card-label-expanded text-white"
                        style={{ backgroundColor: labelColor.bg }}
                      >
                        {label.text || labelColor.name}
                      </div>
                    );
                  })}
                  <button
                    onClick={() => setShowLabelPicker(true)}
                    className="h-5 px-2 rounded-full bg-slate-100 text-[#475569] text-xs hover:bg-slate-200"
                  >
                    +
                  </button>
                </div>
              </div>
            )}

            {/* Due Date Display */}
            {dueDate && (
              <div className="mb-4">
                <h3 className="text-xs font-semibold text-[#475569] mb-2">Due date</h3>
                <div className="flex items-center gap-2">
                  <Checkbox
                    checked={dueComplete}
                    onCheckedChange={handleToggleDueComplete}
                  />
                  <button
                    onClick={() => setShowDatePicker(true)}
                    className={`due-badge due-${dueStatus}`}
                  >
                    <Clock className="w-3 h-3" />
                    <span>{formatDueDate(dueDate)}</span>
                    {dueComplete && <span className="ml-1">âœ“ Complete</span>}
                  </button>
                </div>
              </div>
            )}

            {/* Description */}
            <div className="mb-6">
              <div className="flex items-center gap-3 mb-2">
                <AlignLeft className="w-5 h-5 text-[#475569]" />
                <h3 className="font-semibold text-[#0F172A]">Description</h3>
              </div>
              {isEditingDescription ? (
                <div className="ml-8">
                  <Textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Add a more detailed description..."
                    className="min-h-[100px] mb-2"
                    autoFocus
                  />
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      onClick={handleSaveDescription}
                      className="trello-btn-primary"
                    >
                      Save
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setDescription(card.description || "");
                        setIsEditingDescription(false);
                      }}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <div
                  className={`ml-8 p-3 bg-slate-100 rounded min-h-[60px] text-sm text-[#0F172A] ${canEditCard(userRole) ? 'cursor-pointer hover:bg-slate-200' : ''}`}
                  onClick={() => !readOnly && canEditCard(userRole) && setIsEditingDescription(true)}
                >
                  {description || (canEditCard(userRole) ? "Add a more detailed description..." : "No description")}
                </div>
              )}
            </div>

            {/* Checklists */}
            {checklists.map((checklist, checklistIndex) => {
              const progress = getChecklistProgress([checklist]);
              return (
                <div key={checklistIndex} className="mb-6">
                  <div className="flex items-center gap-3 mb-2">
                    <CheckSquare className="w-5 h-5 text-[#475569]" />
                    <h3 className="font-semibold text-[#0F172A] flex-1">{checklist.title}</h3>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleDeleteChecklist(checklistIndex)}
                      className="text-[#475569] hover:bg-slate-100"
                    >
                      Delete
                    </Button>
                  </div>

                  {/* Progress Bar */}
                  <div className="ml-8 mb-2">
                    <div className="flex items-center gap-2 text-xs text-[#475569] mb-1">
                      <span>{progress.percentage}%</span>
                    </div>
                    <div className="checklist-progress">
                      <div
                        className={`checklist-progress-bar ${progress.percentage === 100 ? 'checklist-progress-complete' : ''}`}
                        style={{ width: `${progress.percentage}%` }}
                      />
                    </div>
                  </div>

                  {/* Items */}
                  <div className="ml-8 space-y-1">
                    {checklist.items.map((item, itemIndex) => (
                      <div key={itemIndex} className="flex items-center gap-2 group">
                        <Checkbox
                          checked={item.completed}
                          onCheckedChange={() => handleToggleChecklistItem(checklistIndex, itemIndex)}
                        />
                        <span className={`flex-1 text-sm ${item.completed ? 'line-through text-[#475569]' : 'text-[#0F172A]'}`}>
                          {item.text}
                        </span>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleDeleteChecklistItem(checklistIndex, itemIndex)}
                          className="opacity-0 group-hover:opacity-100 h-6 w-6 p-0"
                        >
                          <X className="w-3 h-3" />
                        </Button>
                      </div>
                    ))}

                    {/* Add Item */}
                    <div className="flex gap-2">
                      <Input
                        placeholder="Add an item..."
                        value={newItemTexts[checklistIndex] || ""}
                        onChange={(e) => setNewItemTexts({ ...newItemTexts, [checklistIndex]: e.target.value })}
                        onKeyDown={(e) => e.key === "Enter" && handleAddChecklistItem(checklistIndex)}
                        className="h-8 text-sm"
                      />
                      <Button
                        size="sm"
                        onClick={() => handleAddChecklistItem(checklistIndex)}
                        className="trello-btn-primary h-8"
                      >
                        Add
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Attachments */}
            {card.attachments && card.attachments.length > 0 && (
              <div className="mb-6">
                <div className="flex items-center gap-3 mb-3">
                  <Paperclip className="w-5 h-5 text-[#475569]" />
                  <h3 className="font-semibold text-[#0F172A]">Attachments</h3>
                </div>
                <div className="ml-8 space-y-2">
                  {card.attachments.map((attachment) => {
                    const attachmentUrl = resolveAttachmentUrl(attachment.url);
                    return (
                    <div
                      key={attachment._id}
                      className="group flex items-center gap-3 p-2 rounded-lg hover:bg-slate-100 transition-colors"
                    >
                      {/* Thumbnail / Icon */}
                      {isImageType(attachment.type) ? (
                        <a
                          href={attachmentUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-20 h-14 rounded overflow-hidden flex-shrink-0 bg-slate-100"
                        >
                          <img
                            src={attachmentUrl}
                            alt={attachment.name}
                            className="w-full h-full object-cover"
                          />
                        </a>
                      ) : (
                        <a
                          href={attachmentUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-20 h-14 rounded flex-shrink-0 bg-slate-100 flex items-center justify-center"
                        >
                          <FileText className="w-6 h-6 text-[#475569]" />
                        </a>
                      )}

                      {/* Info */}
                      <div className="flex-1 min-w-0">
                        <a
                          href={attachmentUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sm font-medium text-[#0F172A] hover:underline truncate block"
                        >
                          {attachment.name}
                        </a>
                        <span className="text-xs text-[#475569]">
                          {attachment.type.split("/")[1]?.toUpperCase() || "FILE"}
                        </span>
                      </div>

                      {/* Actions */}
                      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <a
                          href={attachmentUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1 rounded hover:bg-slate-200"
                          title="Open"
                        >
                          <ExternalLink className="w-4 h-4 text-[#475569]" />
                        </a>
                        <button
                          onClick={() => attachment._id && handleDeleteAttachment(attachment._id)}
                          className="p-1 rounded hover:bg-slate-200"
                          title="Delete"
                        >
                          <Trash2 className="w-4 h-4 text-[#EF4444]" />
                        </button>
                      </div>
                    </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Upload progress indicator */}
            {isUploading && (
              <div className="mb-6 ml-8 flex items-center gap-2 text-sm text-[#475569]">
                <Loader2 className="w-4 h-4 animate-spin" />
                Uploading attachment...
              </div>
            )}

            {/* Activity / Comments */}
            <div className="mb-6">
              <div className="flex items-center gap-3 mb-3">
                <MessageSquare className="w-5 h-5 text-[#475569]" />
                <h3 className="font-semibold text-[#0F172A]">Activity</h3>
              </div>

              {/* Comment Input */}
              {onAddComment && canComment(userRole) && (
                <div className="ml-8 mb-4">
                  <div className="flex items-start gap-3">
                    <div className="comment-avatar flex-shrink-0">
                      {currentUser?.username?.charAt(0).toUpperCase() || "U"}
                    </div>
                    <div className="flex-1">
                    <Textarea
                      ref={commentRef}
                      placeholder={readOnly ? "Read only" : "Write a comment..."}
                      readOnly={readOnly}
                      disabled={readOnly}
                      value={commentText}
                      onChange={handleCommentChange}
                      className="min-h-[60px] text-sm bg-white border-[#E2E8F0] focus:border-[#6366F1]"
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          handleAddComment();
                        }
                      }}
                    />
                    {showMentionList && safeMembers.length > 0 && (
                      <div className="mt-1 max-h-40 overflow-y-auto rounded-md border border-slate-200 bg-white shadow-lg text-sm">
                        {safeMembers
                          .filter((m) =>
                            mentionQuery
                              ? m.user.username.toLowerCase().includes(mentionQuery.toLowerCase())
                              : true
                          )
                          .slice(0, 8)
                          .map((m) => (
                            <button
                              key={m.user._id}
                              className="w-full text-left px-3 py-2 hover:bg-slate-100 flex items-center gap-2"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                insertMention(m.user.username);
                              }}
                            >
                              <div className="member-avatar-sm">{m.user.username.charAt(0).toUpperCase()}</div>
                              <div>
                                <div className="font-semibold text-[#0F172A]">{m.user.username}</div>
                                <div className="text-xs text-[#64748B]">{m.user.email}</div>
                              </div>
                            </button>
                          ))}
                      </div>
                    )}
                    <div className="flex items-center gap-2 mt-2">
                      {commentText.trim() && (
                        <Button
                          size="sm"
                          onClick={handleAddComment}
                            disabled={isSubmittingComment}
                            className="trello-btn-primary"
                          >
                            {isSubmittingComment ? (
                              <Loader2 className="w-4 h-4 animate-spin mr-1" />
                            ) : null}
                            Save
                          </Button>
                        )}
                        <button
                          onClick={() => activityFileInputRef.current?.click()}
                          disabled={isUploading}
                          className="p-1.5 rounded hover:bg-slate-200 text-[#475569] transition-colors"
                          title="Attach a file"
                        >
                          {isUploading ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Paperclip className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Comments List */}
              {card.comments && card.comments.length > 0 && (
                <div className="ml-8 space-y-4">
                  {[...card.comments].reverse().map((comment) => (
                    <div key={comment._id} className="comment-item group">
                      <div className="comment-avatar flex-shrink-0">
                        {comment.author?.username?.charAt(0).toUpperCase() || "U"}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="text-sm font-semibold text-[#0F172A]">
                            {comment.author?.username || "Unknown"}
                          </span>
                          <span className="comment-timestamp">
                            {getRelativeTime(comment.createdAt)}
                          </span>
                        </div>
                        {editingCommentId === comment._id ? (
                          <div>
                            <Textarea
                              value={editingCommentText}
                              onChange={(e) => setEditingCommentText(e.target.value)}
                              className="min-h-[60px] text-sm bg-white border-[#E2E8F0] focus:border-[#6366F1]"
                              autoFocus
                              onKeyDown={(e) => {
                                if (e.key === "Enter" && !e.shiftKey) {
                                  e.preventDefault();
                                  handleEditComment(comment._id);
                                }
                                if (e.key === "Escape") {
                                  setEditingCommentId(null);
                                  setEditingCommentText("");
                                }
                              }}
                            />
                            <div className="flex gap-2 mt-2">
                              <Button
                                size="sm"
                                onClick={() => handleEditComment(comment._id)}
                                className="trello-btn-primary"
                              >
                                Save
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  setEditingCommentId(null);
                                  setEditingCommentText("");
                                }}
                              >
                                Cancel
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <div>
                            <div className="comment-bubble">
                              {comment.text}
                            </div>
                            {/* Edit / Delete actions */}
                            {(onEditComment || onDeleteComment) && (
                              <div className="flex items-center gap-3 mt-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                {onEditComment && (
                                  <button
                                    onClick={() => {
                                      setEditingCommentId(comment._id);
                                      setEditingCommentText(comment.text);
                                    }}
                                    className="text-xs text-[#475569] hover:text-[#6366F1] font-medium underline decoration-dotted"
                                  >
                                    Edit
                                  </button>
                                )}
                                {onDeleteComment && (
                                  <button
                                    onClick={() => handleDeleteComment(comment._id)}
                                    className="text-xs text-[#475569] hover:text-[#EF4444] font-medium underline decoration-dotted"
                                  >
                                    Delete
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Hidden file inputs */}
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              onChange={handleFileSelect}
              accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.txt,.zip,.rar"
            />
            <input
              ref={activityFileInputRef}
              type="file"
              className="hidden"
              onChange={handleActivityFileSelect}
              accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.txt,.zip,.rar"
            />
          </div>

          {/* Sidebar */}
          <div className="mt-6 rounded-[26px] border border-[#DCE6F5] bg-[linear-gradient(180deg,#FFFFFF_0%,#F7FAFE_100%)] p-5 shadow-[0_18px_40px_rgba(15,23,42,0.05)]">
            <div className="mb-4 flex flex-col gap-1">
              <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#6B7C93]">Card Controls</h3>
              <p className="text-sm text-[#5A7184]">
                Manage structure, metadata, and lifecycle actions without leaving the ticket flow.
              </p>
            </div>

            <div className="grid gap-4 xl:grid-cols-2">
            {canEditCard(userRole) && (
              <div className={cn(sidebarPanelClass, "h-full")}>
                <h4 className="mb-1 text-xs font-semibold uppercase tracking-[0.16em] text-[#6B7C93]">Add to card</h4>
                <p className="mb-3 text-sm text-[#5A7184]">Quick actions for structure and context.</p>
                <div className="space-y-2">
                  <button
                    onClick={() => setShowLabelPicker(!showLabelPicker)}
                    className={sidebarButtonClass}
                  >
                    <Tag className="w-4 h-4" />
                    Labels
                  </button>

                  <button
                    onClick={() => setShowChecklistAdd(!showChecklistAdd)}
                    className={sidebarButtonClass}
                  >
                    <CheckSquare className="w-4 h-4" />
                    Checklist
                  </button>

                  <button
                    onClick={() => setShowDatePicker(!showDatePicker)}
                    className={sidebarButtonClass}
                  >
                    <Clock className="w-4 h-4" />
                    Dates
                  </button>

                  <button className={sidebarButtonClass}>
                    <Image className="w-4 h-4" />
                    Cover
                  </button>

                  <button
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isUploading}
                    className={sidebarButtonClass}
                  >
                    {isUploading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Paperclip className="w-4 h-4" />
                    )}
                    Attachment
                  </button>
                </div>
              </div>
            )}

            <div className={cn(sidebarPanelClass, "h-full")}>
            <h4 className="mb-1 text-xs font-semibold uppercase tracking-[0.16em] text-[#6B7C93]">Actions</h4>
            <p className="mb-3 text-sm text-[#5A7184]">Board-level card controls.</p>
            <div className="space-y-2">
              {/* Move Button */}
              {onMove && canEditCard(userRole) && (
                <button
                  onClick={() => setShowMovePicker(!showMovePicker)}
                  className={sidebarButtonClass}
                >
                  <ChevronDown className="w-4 h-4" />
                  Move
                </button>
              )}

              {canEditCard(userRole) && (
                <button
                  onClick={handleArchiveCard}
                  className={sidebarButtonClass}
                >
                  <Archive className="w-4 h-4" />
                  Archive
                </button>
              )}
              {canDeleteCard(userRole, card, currentUser?._id) && (
                <button
                  onClick={onDelete}
                  className="flex w-full items-center gap-3 rounded-[18px] bg-[#EF4444] px-3.5 py-3 text-left text-sm font-medium text-white transition hover:bg-[#DC2626]"
                >
                  <Trash2 className="w-4 h-4" />
                  Delete
                </button>
              )}
              {!canDeleteCard(userRole, card, currentUser?._id) && (
                <p className="text-xs text-[#64748B] p-2">
                  {userRole === "observer"
                    ? "Read-only access"
                    : userRole === "admin"
                    ? "Limited access"
                    : "Only board admins can delete cards"}
                </p>
              )}
            </div>
            </div>

            {/* Label Picker Popup */}
            {showLabelPicker && (
              <div className={cn(sidebarPopoverClass, "xl:col-span-2")}>
                <h5 className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-[#6B7C93]">Labels</h5>
                <div className="space-y-1">
                  {LABEL_COLORS.map((labelColor) => (
                    <button
                      key={labelColor.color}
                      onClick={() => handleToggleLabel(labelColor.color)}
                      className="w-full h-8 rounded flex items-center px-2"
                      style={{ backgroundColor: labelColor.bg }}
                    >
                      {labels.some((l) => l.color === labelColor.color) && (
                        <span className="text-white text-sm">âœ“</span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Date Picker Popup */}
            {showDatePicker && (
              <div className={cn(sidebarPopoverClass, "xl:col-span-2")}>
                <h5 className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-[#6B7C93]">Due date</h5>
                <Input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="mb-2"
                />
                <div className="flex gap-2">
                  <Button size="sm" onClick={handleSaveDueDate} className="trello-btn-primary">
                    Save
                  </Button>
                  <Button 
                    size="sm" 
                    variant="ghost"
                    onClick={() => {
                      setDueDate("");
                      handleSaveDueDate();
                    }}
                  >
                    Remove
                  </Button>
                </div>
              </div>
            )}

            {/* Add Checklist Popup */}
            {showChecklistAdd && (
              <div className={cn(sidebarPopoverClass, "xl:col-span-2")}>
                <h5 className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-[#6B7C93]">Add checklist</h5>
                <Input
                  placeholder="Checklist title..."
                  value={newChecklistTitle}
                  onChange={(e) => setNewChecklistTitle(e.target.value)}
                  className="mb-2"
                />
                <Button size="sm" onClick={handleAddChecklist} className="trello-btn-primary">
                  Add
                </Button>
              </div>
            )}

            {/* Move Card Picker */}
            {showMovePicker && onMove && (
              <div className={cn(sidebarPopoverClass, "xl:col-span-2")}>
                <h5 className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-[#6B7C93]">Move to list</h5>
                <div className="space-y-1">
                  {lists.filter((l) => l._id !== currentListId).map((list) => (
                    <button
                      key={list._id}
                      disabled={isMoving}
                      onClick={async () => {
                        setIsMoving(true);
                        try {
                          await onMove(list._id);
                          setShowMovePicker(false);
                        } catch {
                          // Error handled by parent
                        } finally {
                          setIsMoving(false);
                        }
                      }}
                      className="w-full text-left px-3 py-2 text-sm rounded hover:bg-indigo-50 hover:text-indigo-700 transition-colors flex items-center gap-2"
                    >
                      <ChevronDown className="w-3 h-3" />
                      {list.title}
                    </button>
                  ))}
                  {lists.filter((l) => l._id !== currentListId).length === 0 && (
                    <p className="text-xs text-[#64748B] p-2">No other lists available</p>
                  )}
                </div>
                {isMoving && (
                  <div className="flex items-center gap-2 mt-2 text-xs text-[#475569]">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Moving...
                  </div>
                )}
              </div>
            )}
            </div>
          </div>
        </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

