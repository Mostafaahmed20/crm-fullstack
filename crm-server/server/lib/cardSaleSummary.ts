import { Order } from "../models/Order.js";
import { OrderPayment } from "../models/OrderPayment.js";
import { getOrderPaymentState } from "./orderPaymentState.js";
import { summarizeCovering } from "./covering.js";

/**
 * What a case may show about money, read from its sale.
 *
 * The card carries no money of its own. Every screen that used to read `card.paymentStatus`,
 * `card.coveringStatus`, `card.sellToAgency` or `card.netPaidToHotel` reads this instead, so the
 * figure on the case and the figure on the sale can never disagree.
 */
export type CardSaleSummary = {
  orderId: string;
  orderNumber: string;
  currency: string;
  /** Total the client is charged, from the sale. */
  customerTotal: number;
  servicesCount: number;
  paymentStatus: ReturnType<typeof getOrderPaymentState>["paymentStatus"];
  verifiedPaid: number;
  pendingPaid: number;
  verifiedOutstanding: number;
  outstandingAfterPending: number;
  coveringStatus: ReturnType<typeof summarizeCovering>["coveringStatus"];
  netPaidToHotel: number;
  margin: number;
};

type CardLike = { _id?: unknown; orderId?: unknown };

/**
 * Sale summaries for a set of cards, keyed by card id. Cards without a sale are simply absent:
 * the case has no money until a sale exists.
 */
export async function cardSaleSummaries(cards: CardLike[]): Promise<Map<string, CardSaleSummary>> {
  const byCard = new Map<string, CardSaleSummary>();
  const orderIds = cards.map((card) => card.orderId).filter((value): value is NonNullable<typeof value> => Boolean(value));
  if (!orderIds.length) return byCard;

  const orders = await Order.find({ _id: { $in: orderIds } })
    .select("orderNumber status accountingStatus currency customerTotal coveringStatus netPaidToHotel items")
    .lean();
  if (!orders.length) return byCard;

  const payments = await OrderPayment.find({ orderId: { $in: orders.map((order: any) => order._id) } })
    .select("orderId amount status")
    .lean();

  const byOrder = new Map<string, any>();
  for (const order of orders as any[]) {
    byOrder.set(String(order._id), order);
  }

  for (const card of cards) {
    const order = byOrder.get(String(card.orderId || ""));
    if (!order) continue;
    const orderPayments = (payments as any[])
      .filter((payment) => String(payment.orderId) === String(order._id))
      .map((payment) => ({ amount: Number(payment.amount || 0), status: String(payment.status || "pending") }));
    const payment = getOrderPaymentState(order, orderPayments);
    const covering = summarizeCovering(order);
    byCard.set(String(card._id), {
      orderId: String(order._id),
      orderNumber: String(order.orderNumber || ""),
      currency: String(order.currency || ""),
      customerTotal: Number(order.customerTotal || 0),
      servicesCount: Array.isArray(order.items) ? order.items.length : 0,
      paymentStatus: payment.paymentStatus,
      verifiedPaid: payment.verifiedPaid,
      pendingPaid: payment.pendingPaid,
      verifiedOutstanding: payment.verifiedOutstanding,
      outstandingAfterPending: payment.outstandingAfterPending,
      coveringStatus: covering.coveringStatus,
      netPaidToHotel: covering.netPaidToHotel,
      margin: covering.margin,
    });
  }

  return byCard;
}

export async function cardSaleSummary(card: CardLike | null | undefined): Promise<CardSaleSummary | null> {
  if (!card || !card.orderId) return null;
  const summaries = await cardSaleSummaries([card]);
  return summaries.get(String(card._id)) || null;
}
