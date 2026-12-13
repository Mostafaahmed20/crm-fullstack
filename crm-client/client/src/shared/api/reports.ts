import { API_URL, IS_PROD, getAuthHeaders, handleResponse } from "./http";

export interface ConfirmedLeadReportRow {
  lead: any;
  customer: any;
  agent: any;
  board: any;
  list: any;
  order: any;
  quotation: any;
  services: any[];
  travelers: any[];
  payments: any[];
  financials: {
    currency: string;
    sellingPrice: number;
    netCost: number;
    profit: number;
    revenueWithoutVat: number;
    paid: number;
    balance: number;
    refunded: number;
    pending: number;
    marginPercent: number;
    paymentStatus: string;
  };
  [key: string]: any;
}

export interface ConfirmedLeadsReportResponse {
  scope: string;
  generatedAt: string;
  items: ConfirmedLeadReportRow[];
  agents: Array<{ _id: string; username: string; email: string; role?: string }>;
  summary: Record<string, any>;
  currencyTotals: Array<any>;
  byAgent: Array<any>;
  pagination: { page: number; limit: number; total: number; totalPages: number; hasNext: boolean };
  filters: { q: string; agentId: string; dateFrom: string; dateTo: string };
}

export const adminReportsApi = {
  getConfirmedLeads: async (filters: { q?: string; agentId?: string; dateFrom?: string; dateTo?: string; page?: number; limit?: number }) => {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => {
      if (value === undefined || value === null || value === "") return;
      params.set(key, String(value));
    });
    const response = await fetch(`${API_URL}/api/admin/reports/confirmed-leads?${params.toString()}`, { headers: getAuthHeaders() });
    return handleResponse<ConfirmedLeadsReportResponse>(response);
  },
};

// Activity API
