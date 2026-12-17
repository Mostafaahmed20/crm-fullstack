import { API_URL, IS_PROD, getAuthHeaders, handleResponse } from "./http";

import type { BoardRole } from "./http";

export type Label = {
  _id?: string;
  color: LabelColor;
  text: string;
};

export type LabelColor = 
  | "green" 
  | "yellow" 
  | "orange" 
  | "red" 
  | "purple" 
  | "blue" 
  | "sky" 
  | "lime" 
  | "pink" 
  | "black";

export type ChecklistItem = {
  _id?: string;
  text: string;
  completed: boolean;
};

export type Checklist = {
  _id?: string;
  title: string;
  items: ChecklistItem[];
};

/**
 * What a case may show about money: its sale's figures, never the card's own.
 * Mirrors CardSaleSummary on the server.
 */
export type CardSaleSummary = {
  orderId: string;
  orderNumber: string;
  currency: string;
  customerTotal: number;
  servicesCount: number;
  paymentStatus: "unpaid" | "pending_verification" | "partially_paid" | "paid";
  verifiedPaid: number;
  pendingPaid: number;
  verifiedOutstanding: number;
  outstandingAfterPending: number;
  coveringStatus: "Requested" | "Paid by VCC" | "Invoiced to agency";
  netPaidToHotel: number;
  margin: number;
};

export type Comment = {
  _id: string;
  text: string;
  author: { _id: string; username: string; email: string };
  createdAt: string;
};

export type Attachment = {
  _id?: string;
  name: string;
  url: string;
  type: string;
};

export type Member = {
  _id: string;
  username: string;
  email: string;
};

export type BoardMember = {
  user: Member;
  role: BoardRole;
};

export type Card = {
  _id: string;
  title: string;
  subject?: string;
  /** Sale created from this request, when an accepted quotation became an order. */
  orderId?: string | null;
  customerPhone?: string;
  customerEmail?: string;
  requester?: string;
  bookingRef?: string;
  reservationRef?: string;
  agencyName?: string;
  destination?: string;
  travelerCount?: number;
  travelServices?: ("Flight" | "Hotel" | "Tour" | "Transfer" | "Other")[];
  hotelName?: string;
  supplierName?: string;
  supplierConfirmationNumber?: string;
  hotelConfirmationNumber?: string;
  voucherNumber?: string;
  checkInDate?: string;
  checkOutDate?: string;
  arrivalDate?: string;
  /** The sale's money, read from the order. The card keeps none of it. */
  sale?: CardSaleSummary | null;
  /** Everyone can read a case; only its owner, the people they add, and an admin may change it. */
  access?: { canEdit: boolean; canManageAccess: boolean; isOwner: boolean };
  editors?: Array<{ user: string } | string>;
  type?: string;
  status?: string;
  priority?: string;
  group?: string;
  salesStage?: "New" | "Contacted" | "Qualified" | "Quoted" | "Follow-up" | "Won" | "Lost";
  qualificationStatus?: "Unqualified" | "Qualified" | "Not a fit";
  leadNeed?: string;
  leadBudget?: number;
  travelDates?: string;
  lossReason?: string;
  followUpAt?: string | null;
  followUpChannel?: "WhatsApp" | "Email" | "Phone" | "Other";
  followUpNote?: string;
  followUpCompleted?: boolean;
  accountingStatus?: "Not ready" | "Ready for accounting" | "Sent to accounting" | "Paid" | "Closed";
  accountingReference?: string;
  accountingNotes?: string;
  agent?: Member;
  source?: string;
  handoverStatus?: "Not set" | "Resolved in shift" | "Pending for next shift";
  handoverSummary?: string;
  handoverDone?: string;
  handoverPending?: string;
  handoverPendingState?: "Yes" | "No";
  handoverBlocker?: string;
  handoverNextAction?: string;
  handoverNextOwner?: Member | string;
  handoverUpdatedAt?: string;
  handoverUpdatedBy?: Member;
  handoverReminderSentAt?: string;
  handoverReminderCount?: number;
  description?: string;
  list: string;
  creator: Member;
  position: number;
  dueDate?: string;
  dueComplete?: boolean;
  labels: Label[];
  members: Member[];
  comments: Comment[];
  attachments: Attachment[];
  checklists: Checklist[];
  cover?: string;
  archived?: boolean;
  slaType?: string;
  slaDueAt?: string;
  slaStartedAt?: string;
  slaStatus?: "Open" | "Breached" | "Met" | "N/A";
  pinned?: boolean;
};

export type CardUpdateData = {
  title?: string;
  subject?: string;
  requester?: string;
  customerPhone?: string;
  customerEmail?: string;
  bookingRef?: string;
  agencyName?: string;
  destination?: string;
  travelerCount?: number;
  travelServices?: ("Flight" | "Hotel" | "Tour" | "Transfer" | "Other")[];
  hotelName?: string;
  supplierName?: string;
  supplierConfirmationNumber?: string;
  hotelConfirmationNumber?: string;
  voucherNumber?: string;
  checkInDate?: string | null;
  checkOutDate?: string | null;
  arrivalDate?: string | null;
  type?: string;
  status?: string;
  priority?: string;
  group?: string;
  agent?: string | null;
  source?: string;
  handoverStatus?: "Not set" | "Resolved in shift" | "Pending for next shift";
  handoverSummary?: string;
  handoverDone?: string;
  handoverPending?: string;
  handoverPendingState?: "Yes" | "No";
  handoverBlocker?: string;
  handoverNextAction?: string;
  handoverNextOwner?: string | null;
  description?: string;
  dueDate?: string | null;
  dueComplete?: boolean;
  labels?: Label[];
  checklists?: Checklist[];
  cover?: string | null;
  archived?: boolean;
  members?: string[];
  slaType?: string;
  pinned?: boolean;
  salesStage?: "New" | "Contacted" | "Qualified" | "Quoted" | "Follow-up" | "Won" | "Lost";
  accountingStatus?: string;
};

export type List = {
  _id: string;
  title: string;
  board: string;
  position: number;
  cards: Card[];
  archived?: boolean;
};

export type Board = {
  _id: string;
  title: string;
  description?: string;
  background: string;
  owner: Member;
  members: BoardMember[];
  lists: List[];
  labels: Label[];
  createdAt: string;
  updatedAt: string;
};

export type Activity = {
  _id: string;
  board: string;
  list?: string;
  card?: string;
  actor: Member;
  type: string;
  message: string;
  meta?: Record<string, unknown>;
  createdAt: string;
};

export type ChatMessage = {
  _id: string;
  board: string;
  author: Member;
  body: string;
  createdAt: string;
  updatedAt: string;
};

// Label color utilities
