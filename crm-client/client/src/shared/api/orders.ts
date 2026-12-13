import { API_URL, IS_PROD, getAuthHeaders, handleResponse } from "./http";

export type QuotationLine = {
  _id?: string;
  serviceType: "Flight" | "Hotel" | "Tour" | "Transfer" | "Other";
  description: string;
  supplierName?: string;
  quantity: number;
  netRate: number;
  sellingRate: number;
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
  nextPaymentDueAt: string | null;
};

export const orderApi = {
  cardSummaries: async (cardIds: string[]) => {
    if (!cardIds.length) return [] as OrderCardSummary[];
    const params = new URLSearchParams({ cardIds: cardIds.slice(0, 100).join(",") });
    const response = await fetch(`${API_URL}/api/orders/card-summaries?${params.toString()}`, { headers: getAuthHeaders() });
    const data = await handleResponse<{ items: OrderCardSummary[] }>(response);
    return data.items || [];
  },
};

// Teammates directory (used to pick the accountant who verified a transfer)
