import { API_URL, getAuthHeaders, handleResponse } from "./http";

export type CustomerRules = {
  duplicateMode: "block" | "warn";
  requireEmail: boolean;
  requireLocation: boolean;
  requireDecisionRole: boolean;
  adminOnlyEdit: boolean;
  adminOnlyDelete: boolean;
};

export const DEFAULT_CUSTOMER_RULES: CustomerRules = {
  duplicateMode: "block",
  requireEmail: false,
  requireLocation: false,
  requireDecisionRole: false,
  adminOnlyEdit: false,
  adminOnlyDelete: true,
};

/** The team's customer rules live on the server so every browser reads the same ones. */
export const appSettingsApi = {
  getCustomerRules: async (): Promise<CustomerRules> => {
    const response = await fetch(`${API_URL}/api/settings/customer-rules`, { headers: getAuthHeaders() });
    const raw = await handleResponse<any>(response);
    return { ...DEFAULT_CUSTOMER_RULES, ...(raw?.customerRules || {}) };
  },
  saveCustomerRules: async (customerRules: Partial<CustomerRules>): Promise<CustomerRules> => {
    const response = await fetch(`${API_URL}/api/settings/customer-rules`, {
      method: "PUT",
      headers: getAuthHeaders(),
      body: JSON.stringify({ customerRules }),
    });
    const raw = await handleResponse<any>(response);
    return { ...DEFAULT_CUSTOMER_RULES, ...(raw?.customerRules || {}) };
  },
};
