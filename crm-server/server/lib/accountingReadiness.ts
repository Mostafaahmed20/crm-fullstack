type ReadinessCustomer = { agencyName?: string; customerName?: string; location?: string; email?: string };
type ReadinessOrderItem = { _id?: unknown; description?: string; salePrice?: number; supplierCost?: number };
export function isAccountingLocked(status: unknown): boolean {
  return ["sent", "received", "closed"].includes(String(status || "").toLowerCase());
}

export function isAccountingClosed(status: unknown): boolean {
  return String(status || "").toLowerCase() === "closed";
}

const ORDER_TERMINAL_STATUSES = ["completed", "closed", "cancelled", "refunded"];

/** A status the sale never leaves on its own: no more money can be recorded against it. */
export function isTerminalOrderStatus(status: unknown): boolean {
  return ORDER_TERMINAL_STATUSES.includes(String(status || "").toLowerCase());
}

/**
 * Where an approved amendment puts the sale back.
 *
 * Resetting only the accounting fields left the order at "completed", which every money rule
 * reads as closed, so the balance the amendment created could never be collected. The reopened
 * sale goes to a status that still accepts payments.
 */
export const AMENDMENT_REOPEN_STATUS = "confirmed" as const;

export function reopenOrderStatusForAmendment(): typeof AMENDMENT_REOPEN_STATUS {
  return AMENDMENT_REOPEN_STATUS;
}

/**
 * Money can be recorded until the sale itself is finished. The accounting handoff locks the
 * sale details (services, prices), not the collection: the accountant is the one who records
 * the balance after the handoff.
 */
export function isSaleFinanciallyClosed(order: { status?: unknown; accountingStatus?: unknown } | null | undefined): boolean {
  if (!order) return false;
  const status = String(order.status || "").toLowerCase();
  return ORDER_TERMINAL_STATUSES.includes(status) || isAccountingClosed(order.accountingStatus);
}

/**
 * The card stage follows the sale once a sale exists: won when the sale is handed to accounting
 * or closed, lost when it is cancelled. Before that, sales owns the stage.
 */
export function deriveSalesStageFromOrder(order: { status?: unknown; accountingStatus?: unknown } | null | undefined): "Won" | "Lost" | undefined {
  if (!order) return undefined;
  const status = String(order.status || "").toLowerCase();
  if (status === "cancelled" || status === "refunded") return "Lost";
  const accounting = String(order.accountingStatus || "").toLowerCase();
  if (["sent", "received", "closed"].includes(accounting) || status === "completed" || status === "closed") {
    return "Won";
  }
  return undefined;
}

export function getAccountingReadiness(input: {
  customer?: ReadinessCustomer | null;
  items?: ReadinessOrderItem[];
  currency?: string;
  balance?: number;
  customerPayments?: { paid?: number; pending?: number };
  travelerCount?: number;
}) {
  const blockers: string[] = [];
  const customer = input.customer;
  const items = input.items || [];

  if (!(customer?.customerName?.trim() || customer?.agencyName?.trim())) {
    blockers.push("Add the customer name");
  }
  if (!Number(input.travelerCount || 0)) blockers.push("Add at least one traveler to the sale");
  if (!input.currency?.trim()) blockers.push("Set the order currency");
  if (!items.length) blockers.push("Add at least one priced service");

  for (const item of items) {
    const label = item.description?.trim() || "Order service";
    if (!Number.isFinite(Number(item.salePrice)) || !Number.isFinite(Number(item.supplierCost))) {
      blockers.push(`Enter selling and supplier cost for ${label}`);
    }
  }

  // A verified deposit is enough to hand the sale to accounting; the balance is collected there.
  if (Number(input.customerPayments?.paid || 0) <= 0) {
    blockers.push("Record the customer deposit or payment");
  }
  if (Number(input.customerPayments?.pending || 0) > 0) {
    blockers.push("Verify the recorded payment before sending to accounting");
  }

  return { ready: blockers.length === 0, blockers };
}
