import { calculateOrderPaymentTotals, calculateOrderSettlement } from "../models/OrderPayment.js";

/**
 * How much of a sale has actually been collected.
 *
 * The order's `status` is the workflow (draft, reserved, in travel...), not the money: it has no
 * "paid" value at all, and a fully collected sale sat at `partially_paid` until accounting closed
 * it. This is the payment state on its own, derived from the payments every time it is read, so it
 * can never drift from them and needs no migration.
 */
export type OrderPaymentStatus = "unpaid" | "partially_paid" | "paid";

export type OrderPaymentState = {
  paymentStatus: OrderPaymentStatus;
  /** Money the accountant has verified, minus refunds. */
  verifiedPaid: number;
  /** Transfers recorded and waiting for an accountant to verify them. */
  pendingPaid: number;
  refunded: number;
  /** What is still owed with no payment recorded against it: total - verified - pending. */
  balanceDue: number;
  customerTotal: number;
  currency: string;
};

type PaymentLike = { amount?: number; status?: string };

export function getOrderPaymentState(
  order: { customerTotal?: number; currency?: string } | null | undefined,
  payments: PaymentLike[] = []
): OrderPaymentState {
  const customerTotal = Number(order?.customerTotal || 0);
  const totals = calculateOrderPaymentTotals(payments as any);
  const settlement = calculateOrderSettlement({
    customerTotal,
    paid: totals.paid,
    refunded: totals.refunded,
    pending: totals.pending,
  });

  const verifiedPaid = Math.max(0, totals.net);
  const pendingPaid = Math.max(0, totals.pending);

  let paymentStatus: OrderPaymentStatus = "unpaid";
  if (verifiedPaid > 0.009 && customerTotal > 0 && verifiedPaid + 0.009 >= customerTotal) {
    paymentStatus = "paid";
  } else if (verifiedPaid > 0.009 || pendingPaid > 0.009) {
    // A recorded transfer is not money yet, but the sale is no longer untouched either.
    paymentStatus = "partially_paid";
  }

  return {
    paymentStatus,
    verifiedPaid,
    pendingPaid,
    refunded: totals.refunded,
    balanceDue: settlement.balanceDue,
    customerTotal,
    currency: String(order?.currency || ""),
  };
}
