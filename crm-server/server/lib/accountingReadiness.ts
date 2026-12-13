type ReadinessCustomer = { agencyName?: string; customerName?: string; location?: string; email?: string };
type ReadinessOrderItem = { _id?: unknown; description?: string; salePrice?: number; supplierCost?: number };
export function isAccountingLocked(status: unknown): boolean {
  return ["sent", "received", "closed"].includes(String(status || "").toLowerCase());
}

export function isAccountingClosed(status: unknown): boolean {
  return String(status || "").toLowerCase() === "closed";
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
