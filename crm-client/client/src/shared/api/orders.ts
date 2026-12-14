import { API_URL, IS_PROD, getAuthHeaders, handleResponse } from "./http";

export type QuotationLine = {
  _id?: string;
  serviceType: "Flight" | "Hotel" | "Tour" | "Transfer" | "Other";
  description: string;
  supplierName?: string;
  quantity: number;
  netRate: number;
  sellingRate: number;
  /** Set when the line follows a travel service on the request: cost comes from it. */
  serviceId?: string;
  serviceSellingPrice?: number;
};

export type QuotationDraft = {
  quotation: Quotation | null;
  lines: QuotationLine[];
  currency: string;
  /** True when the lines came from the request's travel services. */
  generated: boolean;
  /** True when the version shown was already sent or accepted and no longer follows services. */
  frozen: boolean;
};

export type Quotation = {
  _id: string;
  version: number;
  status: "Draft" | "Sent" | "Accepted" | "Rejected" | "Expired";
  currency: string;
  lines: QuotationLine[];
  notes?: string;
  createdAt: string;
};

export const quotationApi = {
  list: async (boardId: string, cardId: string) => {
    const response = await fetch(`${API_URL}/api/boards/${boardId}/requests/${cardId}/quotations`, { headers: getAuthHeaders() });
    return handleResponse<Quotation[]>(response);
  },
  /** The quote to edit: the draft kept in step with the travel services, or a fresh one. */
  draft: async (boardId: string, cardId: string, fresh = false) => {
    const response = await fetch(`${API_URL}/api/boards/${boardId}/requests/${cardId}/quotations/draft${fresh ? "?fresh=1" : ""}`, { headers: getAuthHeaders() });
    return handleResponse<QuotationDraft>(response);
  },
  create: async (boardId: string, cardId: string, data: Pick<Quotation, "currency" | "lines"> & { notes?: string }) => {
    const response = await fetch(`${API_URL}/api/boards/${boardId}/requests/${cardId}/quotations`, {
      method: "POST", headers: getAuthHeaders(), body: JSON.stringify(data),
    });
    return handleResponse<Quotation>(response);
  },
  update: async (boardId: string, cardId: string, quotationId: string, data: Partial<Pick<Quotation, "status" | "currency" | "lines" | "notes">>) => {
    const response = await fetch(`${API_URL}/api/boards/${boardId}/requests/${cardId}/quotations/${quotationId}`, {
      method: "PATCH", headers: getAuthHeaders(), body: JSON.stringify(data),
    });
    return handleResponse<Quotation>(response);
  },
  convertToOrder: async (boardId: string, cardId: string, quotationId: string, customerId?: string) => {
    const response = await fetch(`${API_URL}/api/boards/${boardId}/requests/${cardId}/quotations/${quotationId}/convert-to-order`, {
      method: "POST",
      headers: getAuthHeaders(),
      body: JSON.stringify(customerId ? { customerId } : {}),
    });
    return handleResponse<{
      order: { _id: string; orderNumber: string; customerId?: unknown };
      duplicate: boolean;
      customerId?: string;
      itemWarnings?: string[];
    }>(response);
  },
};

// Travel services moved to features/travel-services; kept here so older imports keep working.
export type { TravelService, TravelServiceType, TravelServiceInput } from "@/features/travel-services/api";
export { travelServiceApi } from "@/features/travel-services/api";

// Order summaries for cases (cards) that already have a sale
export type OrderCardSummary = {
  cardId: string;
  orderId: string;
  orderNumber: string;
  status: string;
  accountingStatus: string;
  currency: string;
  servicesCount: number;
  servicesTotal: number;
  totalCost: number;
  grossMargin: number;
  paid: number;
  pendingAmount: number;
  balance: number;
  /** Derived from the sale's payments. A recorded but unverified transfer is its own state. */
  paymentStatus?: "unpaid" | "pending_verification" | "partially_paid" | "paid";
  verifiedPaid?: number;
  pendingPaid?: number;
  verifiedOutstanding?: number;
  outstandingAfterPending?: number;
  coveringStatus?: string;
  netPaidToHotel?: number;
  nextPaymentDueAt: string | null;
};

/** A sale action that the API refused, carrying the checklist blockers when it sent them. */
export class OrderActionError extends Error {
  blockers: string[];
  code?: string;
  constructor(message: string, blockers: string[] = [], code?: string) {
    super(message);
    this.name = "OrderActionError";
    this.blockers = blockers;
    this.code = code;
  }
}

export const orderApi = {
  /** The real handoff: the checklist, the snapshot, the card mirror and the audit event. */
  handoff: async (orderId: string) => {
    const response = await fetch(`${API_URL}/api/orders/${orderId}/accounting/handoff`, {
      method: "POST",
      headers: getAuthHeaders(),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new OrderActionError(
        String(body?.message || "Could not send the sale to accounting"),
        Array.isArray(body?.blockers) ? body.blockers.map(String) : [],
        typeof body?.code === "string" ? body.code : undefined
      );
    }
    return response.json() as Promise<{
      order: { _id: string; orderNumber: string; accountingStatus: string };
      snapshot: Record<string, unknown>;
    }>;
  },
  cardSummaries: async (cardIds: string[]) => {
    if (!cardIds.length) return [] as OrderCardSummary[];
    const params = new URLSearchParams({ cardIds: cardIds.slice(0, 100).join(",") });
    const response = await fetch(`${API_URL}/api/orders/card-summaries?${params.toString()}`, { headers: getAuthHeaders() });
    const data = await handleResponse<{ items: OrderCardSummary[] }>(response);
    return data.items || [];
  },
};

// Teammates directory (used to pick the accountant who verified a transfer)
