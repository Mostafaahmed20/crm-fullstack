import { calculateOrderPaymentTotals } from "../models/OrderPayment.js";

/**
 * How much of a sale has actually been collected.
 *
 * The order's `status` is the workflow (draft, reserved, in travel...), not the money: it has no
 * "paid" value at all, and a fully collected sale sat at `partially_paid` until accounting closed
 * it. This is the payment state on its own, derived from the payments every time it is read, so it
 * can never drift from them and needs no migration.
 *
 * A recorded transfer is not money. Until an accountant verifies it the sale is
 * `pending_verification`, and the two outstanding figures are reported apart: what is genuinely
 * still uncollected, and what would be left if every pending transfer cleared. Collapsing them
 * into one number hid a collection gap behind a transfer nobody had checked.
 */
export type OrderPaymentStatus = "unpaid" | "pending_verification" | "partially_paid" | "paid";

export type OrderPaymentState = {
  paymentStatus: OrderPaymentStatus;
  /** Money the accountant has verified, minus refunds. */
  verifiedPaid: number;
  /** Transfers recorded and waiting for an accountant to verify them. */
  pendingPaid: number;
  refunded: number;
  /** Total minus verified money: what is actually still uncollected. */
  verifiedOutstanding: number;
  /** What would remain if every pending transfer cleared: total - verified - pending. */
  outstandingAfterPending: number;
  customerTotal: number;
  currency: string;
};

type PaymentLike = { amount?: number; status?: string };

const EPSILON = 0.009;

export function getOrderPaymentState(
  order: { customerTotal?: number; currency?: string } | null | undefined,
  payments: PaymentLike[] = []
): OrderPaymentState {
  const customerTotal = Number(order?.customerTotal || 0);
  const totals = calculateOrderPaymentTotals(payments as any);

  const verifiedPaid = Math.max(0, totals.net);
  const pendingPaid = Math.max(0, totals.pending);
  const verifiedOutstanding = Math.max(0, Math.round((customerTotal - verifiedPaid) * 100) / 100);
  const outstandingAfterPending = Math.max(0, Math.round((customerTotal - verifiedPaid - pendingPaid) * 100) / 100);

  let paymentStatus: OrderPaymentStatus = "unpaid";
  if (verifiedPaid > EPSILON && customerTotal > 0 && verifiedOutstanding <= EPSILON) {
    paymentStatus = "paid";
  } else if (verifiedPaid > EPSILON) {
    paymentStatus = "partially_paid";
  } else if (pendingPaid > EPSILON) {
    // Nothing is verified yet, so this is not partial payment, it is an unverified transfer.
    paymentStatus = "pending_verification";
  }

  return {
    paymentStatus,
    verifiedPaid,
    pendingPaid,
    refunded: totals.refunded,
    verifiedOutstanding,
    outstandingAfterPending,
    customerTotal,
    currency: String(order?.currency || ""),
  };
}
