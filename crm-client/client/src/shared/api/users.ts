import { API_URL, IS_PROD, getAuthHeaders, handleResponse } from "./http";

export type DirectoryUser = {
  _id: string;
  username: string;
  email: string;
  role?: string;
  workflowRoles?: Array<"sales" | "operations" | "accounting">;
};

export const userDirectoryApi = {
  list: async () => {
    const response = await fetch(`${API_URL}/api/users/directory`, { headers: getAuthHeaders() });
    const data = await handleResponse<{ users: DirectoryUser[] }>(response);
    return data.users || [];
  },
};

// Reservation lookup API
export interface ReservationLookupLead {
  _id: string;
  title: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  destination: string;
  travelDates: string;
  checkInDate?: string;
  checkOutDate?: string;
  adultCount: number;
  childCount: number;
  travelerCount: number;
  travelServices: string[];
  salesStage: string;
  status: string;
  source: string;
  leadNeed: string;
  description: string;
  agent: { username?: string; email?: string } | null;
  createdAt?: string;
}

export interface ReservationLookupResult {
  reservationRef: string;
  lead: ReservationLookupLead | null;
  workspace: { boardId: string; boardTitle: string; listTitle: string } | null;
  order: {
    _id: string;
    orderNumber: string;
    status: string;
    accountingStatus: string;
    currency: string;
    customerTotal: number;
    supplierCost: number;
    grossMargin: number;
    amountPaid: number;
    balance: number;
  } | null;
}

export const reservationApi = {
  lookup: async (reference: string) => {
    const response = await fetch(`${API_URL}/api/reservations/lookup/${encodeURIComponent(reference)}`, { headers: getAuthHeaders() });
    return handleResponse<ReservationLookupResult>(response);
  },
};

// Admin reports API
