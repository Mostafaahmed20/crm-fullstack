/**
 * The client a sale belongs to, made safe to read.
 *
 * A sale outlives its client profile: an administrator can delete a profile, and a sale recorded
 * from a name and a phone may have none at all. The populated field then arrives null, and the
 * screens that read `.customerName` off it fell over. The API now always answers with a client
 * object, carrying the name the sale remembers.
 */
export const DELETED_CUSTOMER_LABEL = "Deleted client";

export type SafeOrderCustomer = {
  _id: string | null;
  customerName: string;
  agencyName: string;
  email: string;
};

export function safeOrderCustomer(customer: any, snapshot?: string | null): SafeOrderCustomer {
  if (customer && typeof customer === "object" && (customer.customerName || customer.agencyName || customer.email)) {
    return {
      _id: customer._id ? String(customer._id) : null,
      customerName: String(customer.customerName || customer.agencyName || customer.email || ""),
      agencyName: String(customer.agencyName || ""),
      email: String(customer.email || ""),
    };
  }
  return {
    _id: null,
    customerName: String(snapshot || DELETED_CUSTOMER_LABEL),
    agencyName: "",
    email: "",
  };
}

/** The same answer for a whole order document, so every screen can read it without a guard. */
export function withSafeCustomer<T extends Record<string, any>>(order: T): T & { customerId: SafeOrderCustomer } {
  return {
    ...order,
    customerId: safeOrderCustomer(order.customerId, order.customerNameSnapshot),
  };
}
