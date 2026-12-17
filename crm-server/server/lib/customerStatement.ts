/**
 * A client statement: the running ledger Mostafa was rebuilding by hand at month end.
 *
 * The money already lives in two places - a sale carries what the client owes, a payment
 * carries what they paid - so the statement is derived from those, never stored. That keeps
 * it impossible for the ledger to disagree with the sale it came from.
 *
 * Rules that matter:
 * - Only verified money counts. A transfer waiting for an accountant is reported apart, because
 *   a statement that treats an unverified transfer as paid is the mistake the statement exists to
 *   catch.
 * - One currency at a time. Adding USD sales to SAR payments would produce a balance that means
 *   nothing, so the caller picks a currency and the rows are filtered to it.
 * - A cancelled sale is not a charge, so it is left out; its refunds still show.
 */

export type StatementEntryKind = "sale" | "payment" | "refund";

export type StatementEntry = {
  date: string;
  kind: StatementEntryKind;
  reference: string;
  description: string;
  debit: number;
  credit: number;
  /** What the client owes after this row. */
  balance: number;
};

export type CustomerStatement = {
  currency: string;
  openingBalance: number;
  entries: StatementEntry[];
  totals: {
    debit: number;
    credit: number;
    closingBalance: number;
  };
  /** Transfers recorded but not yet verified by accounting: not part of the balance. */
  pending: {
    count: number;
    amount: number;
  };
};

type OrderLike = {
  _id: string;
  orderNumber?: string;
  createdAt?: Date | string;
  customerTotal?: number;
  currency?: string;
  status?: string;
};

type PaymentLike = {
  orderId: string;
  amount?: number;
  currency?: string;
  status?: string;
  paidAt?: Date | string;
  refundedAt?: Date | string;
  createdAt?: Date | string;
  paymentMethod?: string;
  paymentReference?: string;
};

function round(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

function toDate(value: Date | string | undefined): Date {
  const date = value ? new Date(value) : new Date(0);
  return Number.isNaN(date.getTime()) ? new Date(0) : date;
}

function isCancelled(order: OrderLike): boolean {
  return String(order.status || "").toLowerCase() === "cancelled";
}

/** Every currency the client has money in, most used first. */
export function statementCurrencies(orders: OrderLike[], payments: PaymentLike[]): string[] {
  const counts = new Map<string, number>();
  const bump = (value: unknown) => {
    const currency = String(value || "").trim().toUpperCase();
    if (!currency) return;
    counts.set(currency, (counts.get(currency) || 0) + 1);
  };
  orders.forEach((order) => bump(order.currency));
  payments.forEach((payment) => bump(payment.currency));
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([currency]) => currency);
}

export function buildCustomerStatement({
  orders,
  payments,
  currency,
  from,
}: {
  orders: OrderLike[];
  payments: PaymentLike[];
  currency: string;
  /** Rows before this day are folded into the opening balance instead of listed. */
  from?: string;
}): CustomerStatement {
  const wanted = String(currency || "").trim().toUpperCase();
  const orderById = new Map(orders.map((order) => [String(order._id), order]));

  const rows: Array<Omit<StatementEntry, "balance">> = [];

  for (const order of orders) {
    if (String(order.currency || "").toUpperCase() !== wanted) continue;
    if (isCancelled(order)) continue;
    rows.push({
      date: toDate(order.createdAt).toISOString(),
      kind: "sale",
      reference: String(order.orderNumber || ""),
      description: `Sale ${order.orderNumber || ""}`.trim(),
      debit: round(Number(order.customerTotal || 0)),
      credit: 0,
    });
  }

  let pendingCount = 0;
  let pendingAmount = 0;

  for (const payment of payments) {
    if (String(payment.currency || "").toUpperCase() !== wanted) continue;
    const order = orderById.get(String(payment.orderId));
    const orderNumber = String(order?.orderNumber || "");
    const status = String(payment.status || "pending").toLowerCase();
    const amount = round(Number(payment.amount || 0));
    const method = String(payment.paymentMethod || "").replaceAll("_", " ").trim();
    const reference = String(payment.paymentReference || "").trim();
    const label = [`Payment${method ? ` · ${method}` : ""}`, orderNumber, reference]
      .filter(Boolean)
      .join(" · ");

    if (status === "posted") {
      rows.push({
        date: toDate(payment.paidAt || payment.createdAt).toISOString(),
        kind: "payment",
        reference: reference || orderNumber,
        description: label,
        debit: 0,
        credit: amount,
      });
    } else if (status === "refunded") {
      rows.push({
        date: toDate(payment.refundedAt || payment.paidAt || payment.createdAt).toISOString(),
        kind: "refund",
        reference: reference || orderNumber,
        description: `Refund${orderNumber ? ` · ${orderNumber}` : ""}`,
        debit: amount,
        credit: 0,
      });
    } else if (status === "pending") {
      pendingCount += 1;
      pendingAmount = round(pendingAmount + amount);
    }
  }

  // Oldest first, and a sale before the payment made against it on the same day.
  const kindOrder: Record<StatementEntryKind, number> = { sale: 0, refund: 1, payment: 2 };
  rows.sort((a, b) => {
    const diff = new Date(a.date).getTime() - new Date(b.date).getTime();
    if (diff !== 0) return diff;
    return kindOrder[a.kind] - kindOrder[b.kind];
  });

  const fromTime = from ? toDate(from).getTime() : null;
  let openingBalance = 0;
  let debit = 0;
  let credit = 0;
  const entries: StatementEntry[] = [];
  let balance = 0;

  for (const row of rows) {
    if (fromTime !== null && new Date(row.date).getTime() < fromTime) {
      openingBalance = round(openingBalance + row.debit - row.credit);
      continue;
    }
    debit = round(debit + row.debit);
    credit = round(credit + row.credit);
    balance = round(balance + row.debit - row.credit);
    entries.push({ ...row, balance });
  }

  return {
    currency: wanted,
    openingBalance,
    entries,
    totals: {
      debit,
      credit,
      closingBalance: round(openingBalance + balance),
    },
    pending: { count: pendingCount, amount: pendingAmount },
  };
}
