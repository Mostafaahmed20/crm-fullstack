/** How a sale's supplier cost is covered, and what it means for the margin. */
export const COVERING_STATUSES = ["Requested", "Paid by VCC", "Invoiced to agency"] as const;

export type CoveringStatus = (typeof COVERING_STATUSES)[number];

export function isCoveringStatus(value: unknown): value is CoveringStatus {
  return typeof value === "string" && (COVERING_STATUSES as readonly string[]).includes(value);
}

export type CoveringSummary = {
  coveringStatus: CoveringStatus;
  /** What the client is charged for the sale. */
  sellToAgency: number;
  /** What was actually paid to the hotel, recorded on the sale. */
  netPaidToHotel: number;
  /** What the supplier invoices on the sale say, when they have been recorded. */
  supplierInvoiced: number;
  margin: number;
  currency: string;
};

export function summarizeCovering(order: {
  coveringStatus?: string;
  netPaidToHotel?: number;
  customerTotal?: number;
  currency?: string;
}, supplierInvoiced = 0): CoveringSummary {
  const coveringStatus = isCoveringStatus(order.coveringStatus) ? order.coveringStatus : "Requested";
  const sellToAgency = Number(order.customerTotal || 0);
  const netPaidToHotel = Number(order.netPaidToHotel || 0);
  return {
    coveringStatus,
    sellToAgency,
    netPaidToHotel,
    supplierInvoiced: Number(supplierInvoiced || 0),
    margin: sellToAgency - netPaidToHotel,
    currency: String(order.currency || ""),
  };
}
