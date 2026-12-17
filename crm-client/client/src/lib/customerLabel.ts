/**
 * A client name for display, whatever shape the API hands back.
 *
 * A sale can outlive its client profile (the profile was deleted, or the sale was recorded before
 * one existed), and the API then sends null. Reading `.customerName` off that null took the whole
 * Orders screen down, so every screen asks this helper instead.
 */
export const DELETED_CUSTOMER_LABEL = "Deleted client";

export function customerLabel(value: unknown): string {
  if (!value) return DELETED_CUSTOMER_LABEL;
  if (typeof value === "string") return value || DELETED_CUSTOMER_LABEL;
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    const name = record.customerName || record.agencyName || record.name || record.email || record._id;
    return name ? String(name) : DELETED_CUSTOMER_LABEL;
  }
  return DELETED_CUSTOMER_LABEL;
}

export function customerEmail(value: unknown): string {
  if (value && typeof value === "object") {
    const email = (value as Record<string, unknown>).email;
    return email ? String(email) : "";
  }
  return "";
}
