import { TRAVEL_SERVICE_TYPES } from "./travelService.schema.js";

/** The fields a client is allowed to set on a travel service. */
export const SERVICE_INPUT_FIELDS = [
  "type",
  "title",
  "supplierName",
  "pricingSource",
  "supplierReference",
  "currency",
  "netCost",
  "sellingPrice",
  "status",
  "details",
  "notes",
] as const;

export function pickServiceInput(body: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(body).filter(([key]) => (SERVICE_INPUT_FIELDS as readonly string[]).includes(key)));
}

/** Returns an error message, or null when the payload is acceptable. */
export function validateServiceInput(data: Record<string, unknown>): string | null {
  if (data.type && !TRAVEL_SERVICE_TYPES.includes(data.type as (typeof TRAVEL_SERVICE_TYPES)[number])) {
    return "Invalid travel service type";
  }
  if (data.currency && !/^[A-Za-z]{3}$/.test(String(data.currency))) {
    return "Currency must be a three-letter code";
  }
  for (const field of ["netCost", "sellingPrice"] as const) {
    if (data[field] !== undefined && (!Number.isFinite(Number(data[field])) || Number(data[field]) < 0)) {
      return `${field} must be a non-negative number`;
    }
  }
  return null;
}

export function validateNewService(data: Record<string, unknown>): string | null {
  if (!data.type || !String(data.title || "").trim()) return "Service type and title are required";
  return validateServiceInput(data);
}
