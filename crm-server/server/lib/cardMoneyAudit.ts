/**
 * The gate for removing the money fields the card still carries.
 *
 * The card still carries paymentStatus, coveringStatus, sellToAgency, netPaidToHotel, serviceOrders
 * and the accounting handoff fields, all of which the sale also holds. Before anything is removed
 * this reports, per field, how many cards hold a value, how many agree with the sale, how many
 * disagree, and how many would lose data because the card is the only place the value exists.
 *
 * It never writes. Run it against a copy first:
 *   MONGODB_URI=... npx tsx migrations/audit-card-money-duplicates.ts
 *   MONGODB_URI=... npx tsx migrations/audit-card-money-duplicates.ts --json
 */
import { Card } from "../models/Card.js";
import { Order } from "../models/Order.js";
import { OrderFulfillment } from "../models/OrderFulfillment.js";
import { OrderPayment } from "../models/OrderPayment.js";
import { getOrderPaymentState } from "./orderPaymentState.js";

export type FieldReport = {
  field: string;
  holding: number;
  matches: number;
  differs: number;
  onlyOnCard: number;
  sampleDiffs: string[];
};

const CARD_ACCOUNTING_VALUES = ["Not ready", "Ready for accounting", "Sent to accounting", "Paid", "Closed"];

/** What the card should read once the sale is the only owner of the fact. */
function expectedAccountingStatus(order: { accountingStatus?: string } | null): string {
  switch (String(order?.accountingStatus || "not_ready")) {
    case "sent":
      return "Sent to accounting";
    case "received":
      return "Accounting received";
    case "closed":
      return "Closed";
    default:
      return "Not ready";
  }
}

function sameText(a: unknown, b: unknown): boolean {
  return String(a ?? "").trim() === String(b ?? "").trim();
}

function sameMoney(a: unknown, b: unknown): boolean {
  return Math.abs(Number(a || 0) - Number(b || 0)) < 0.009;
}


export type CardMoneyAuditSummary = {
  cards: number;
  cardsWithSale: number;
  cardsWithoutSale: number;
  cardsWithAnyDifference: number;
  valuesOutsideCardEnum: string[];
  fields: FieldReport[];
};

/** The fields the removal migration unsets. The audit also watches accounting fields it does not remove. */
export const REMOVED_MONEY_FIELDS = ["paymentStatus", "coveringStatus", "sellToAgency", "netPaidToHotel", "serviceOrders"] as const;

/** Which fields a removal would lose. Empty means the sale already holds everything. */
export function cardMoneyRemovalBlockers(summary: CardMoneyAuditSummary): string[] {
  const blockers: string[] = [];
  for (const report of summary.fields) {
    if (!(REMOVED_MONEY_FIELDS as readonly string[]).includes(report.field)) continue;
    if (report.differs > 0) blockers.push(`${report.field}: ${report.differs} card(s) disagree with the sale`);
    if (report.onlyOnCard > 0) blockers.push(`${report.field}: ${report.onlyOnCard} card(s) hold a value the sale does not`);
  }
  return blockers;
}

/** Cards and sales as they are now, compared field by field. Read-only. */
export async function auditCardMoneyFields(): Promise<CardMoneyAuditSummary> {
  // Read the raw collection: the model no longer declares these paths, and a lean model query
  // would come back without them, making a removal look safe when it is not.
  const cards = (await Card.collection.find({}, {
    projection: {
      title: 1,
      orderId: 1,
      accountingStatus: 1,
      accountingReference: 1,
      accountingNotes: 1,
      paymentStatus: 1,
      coveringStatus: 1,
      sellToAgency: 1,
      netPaidToHotel: 1,
      serviceOrders: 1,
    },
  }).toArray()) as any[];

  const withSale = cards.filter((card) => Boolean(card.orderId));
  const orders = withSale.length
    ? await Order.find({ _id: { $in: withSale.map((card) => card.orderId) } })
        .select("orderNumber accountingStatus accountingReference accountingNotes customerTotal supplierCost amountPaid coveringStatus netPaidToHotel items")
        .lean()
    : [];
  const orderById = new Map(orders.map((order) => [String(order._id), order]));

  const fulfillments = orders.length
    ? await OrderFulfillment.find({ orderId: { $in: orders.map((order) => order._id) }, status: { $ne: "cancelled" } })
        .select("orderId supplierInvoiceAmount supplierPayments")
        .lean()
    : [];
  const supplierPaidByOrder = new Map<string, number>();
  for (const fulfillment of fulfillments) {
    const paid = (fulfillment.supplierPayments || []).reduce((sum, payment: any) => sum + Number(payment.amount || 0), 0);
    const key = String(fulfillment.orderId);
    supplierPaidByOrder.set(key, (supplierPaidByOrder.get(key) || 0) + paid);
  }

  // The card's payment status is a copy of what the payments add up to. Compare it to that, not to
  // a stored aggregate on the order, which can itself be stale.
  const payments = orders.length
    ? await OrderPayment.find({ orderId: { $in: orders.map((order) => order._id) } }).select("orderId amount status").lean()
    : [];
  const paymentsByOrder = new Map<string, Array<{ amount: number; status: string }>>();
  for (const payment of payments as any[]) {
    const key = String(payment.orderId);
    const list = paymentsByOrder.get(key) || [];
    list.push({ amount: Number(payment.amount || 0), status: String(payment.status || "pending") });
    paymentsByOrder.set(key, list);
  }
  const expectedPaymentLabel = (order: any): string => {
    const state = getOrderPaymentState(order, paymentsByOrder.get(String(order._id)) || []);
    switch (state.paymentStatus) {
      case "paid":
        return "Paid";
      case "partially_paid":
        return "Partially paid";
      case "pending_verification":
        return "Pending";
      default:
        return "Unpaid";
    }
  };

  const reports: FieldReport[] = [
    { field: "accountingStatus", holding: 0, matches: 0, differs: 0, onlyOnCard: 0, sampleDiffs: [] },
    { field: "accountingReference", holding: 0, matches: 0, differs: 0, onlyOnCard: 0, sampleDiffs: [] },
    { field: "accountingNotes", holding: 0, matches: 0, differs: 0, onlyOnCard: 0, sampleDiffs: [] },
    { field: "paymentStatus", holding: 0, matches: 0, differs: 0, onlyOnCard: 0, sampleDiffs: [] },
    { field: "sellToAgency", holding: 0, matches: 0, differs: 0, onlyOnCard: 0, sampleDiffs: [] },
    { field: "netPaidToHotel", holding: 0, matches: 0, differs: 0, onlyOnCard: 0, sampleDiffs: [] },
    { field: "serviceOrders", holding: 0, matches: 0, differs: 0, onlyOnCard: 0, sampleDiffs: [] },
    { field: "coveringStatus", holding: 0, matches: 0, differs: 0, onlyOnCard: 0, sampleDiffs: [] },
  ];
  const byField = new Map(reports.map((report) => [report.field, report]));
  const outsideEnum: string[] = [];
  let cardsWithAnyDiff = 0;

  for (const card of withSale) {
    const order = orderById.get(String(card.orderId));
    if (!order) continue;
    let cardHasDiff = false;
    const note = (field: string, detail: string) => {
      cardHasDiff = true;
      const report = byField.get(field)!;
      report.differs += 1;
      if (report.sampleDiffs.length < 5) report.sampleDiffs.push(detail);
    };

    const accountingStatus = String(card.accountingStatus || "");
    if (accountingStatus && accountingStatus !== "Not ready") {
      byField.get("accountingStatus")!.holding += 1;
      if (!CARD_ACCOUNTING_VALUES.includes(accountingStatus)) outsideEnum.push(`${card.title}: ${accountingStatus}`);
      if (sameText(accountingStatus, expectedAccountingStatus(order))) byField.get("accountingStatus")!.matches += 1;
      else note("accountingStatus", `${card.title}: card "${accountingStatus}" vs sale "${expectedAccountingStatus(order)}"`);
    }

    for (const field of ["accountingReference", "accountingNotes"] as const) {
      const value = String((card as any)[field] || "");
      const orderValue = String((order as any)[field] || "");
      if (!value) {
        if (orderValue) byField.get(field)!.onlyOnCard += 0;
        continue;
      }
      byField.get(field)!.holding += 1;
      if (sameText(value, orderValue)) byField.get(field)!.matches += 1;
      else if (!orderValue) {
        byField.get(field)!.onlyOnCard += 1;
        note(field, `${card.title}: card "${value}", the sale has nothing`);
      } else {
        note(field, `${card.title}: card "${value}" vs sale "${orderValue}"`);
      }
    }

    const paymentStatus = String(card.paymentStatus || "");
    if (paymentStatus) {
      byField.get("paymentStatus")!.holding += 1;
      const expected = expectedPaymentLabel(order);
      if (sameText(paymentStatus, expected)) byField.get("paymentStatus")!.matches += 1;
      else note("paymentStatus", `${card.title}: card "${paymentStatus}" vs sale "${expected}"`);
    }

    const sellToAgency = Number(card.sellToAgency || 0);
    if (sellToAgency > 0) {
      byField.get("sellToAgency")!.holding += 1;
      if (sameMoney(sellToAgency, order.customerTotal)) byField.get("sellToAgency")!.matches += 1;
      else note("sellToAgency", `${card.title}: card ${sellToAgency} vs sale total ${order.customerTotal}`);
    }

    const cardNetPaid = Number(card.netPaidToHotel || 0);
    const orderNetPaid = Number(order.netPaidToHotel || 0);
    const supplierPaid = supplierPaidByOrder.get(String(order._id)) || 0;
    if (cardNetPaid > 0 || orderNetPaid > 0) {
      if (cardNetPaid > 0) byField.get("netPaidToHotel")!.holding += 1;
      if (sameMoney(cardNetPaid, orderNetPaid)) byField.get("netPaidToHotel")!.matches += 1;
      else if (orderNetPaid <= 0) {
        // The sale has no figure yet: the card value is the only record, so it is a backfill.
        byField.get("netPaidToHotel")!.onlyOnCard += 1;
        note("netPaidToHotel", `${card.title}: card ${cardNetPaid}, the sale still says 0`);
      } else {
        note("netPaidToHotel", `${card.title}: card ${cardNetPaid} vs sale ${orderNetPaid}${supplierPaid ? ` (supplier payments total ${supplierPaid})` : ""}`);
      }
    }

    const serviceOrders = Array.isArray((card as any).serviceOrders) ? (card as any).serviceOrders : [];
    if (serviceOrders.length) {
      byField.get("serviceOrders")!.holding += 1;
      const cardTotal = serviceOrders.reduce((sum: number, entry: any) => sum + Number(entry.price || 0) * Number(entry.quantity || 1), 0);
      const itemTotal = (order.items || []).reduce((sum: number, entry: any) => sum + Number(entry.salePrice || 0) * Number(entry.quantity || 1), 0);
      if (serviceOrders.length === (order.items || []).length && sameMoney(cardTotal, itemTotal)) {
        byField.get("serviceOrders")!.matches += 1;
      } else {
        note("serviceOrders", `${card.title}: card ${serviceOrders.length} lines / ${cardTotal} vs sale ${(order.items || []).length} lines / ${itemTotal}`);
      }
    }

    const coveringStatus = String(card.coveringStatus || "");
    if (coveringStatus && coveringStatus !== "Requested") {
      byField.get("coveringStatus")!.holding += 1;
      const expected = String(order.coveringStatus || "Requested");
      if (sameText(coveringStatus, expected)) byField.get("coveringStatus")!.matches += 1;
      else if (expected === "Requested") {
        // The sale never had a covering stage: this is a backfill, not a value to drop.
        byField.get("coveringStatus")!.onlyOnCard += 1;
        note("coveringStatus", `${card.title}: card "${coveringStatus}", the sale still says "Requested"`);
      } else {
        note("coveringStatus", `${card.title}: card "${coveringStatus}" vs sale "${expected}"`);
      }
    }

    if (cardHasDiff) cardsWithAnyDiff += 1;
  }

  // A card with no sale is the worst case for a removal: nothing else holds the figure, so any
  // money value on it would simply be gone. Count every one of them as a blocker.
  const withoutSale = cards.filter((card) => !card.orderId);
  for (const card of withoutSale) {
    for (const field of ["paymentStatus", "sellToAgency", "netPaidToHotel", "coveringStatus", "serviceOrders"] as const) {
      const raw = (card as any)[field];
      const held = Array.isArray(raw) ? raw.length > 0 : field === "sellToAgency" || field === "netPaidToHotel" ? Number(raw || 0) > 0 : Boolean(String(raw || ""));
      if (!held) continue;
      const report = byField.get(field)!;
      report.holding += 1;
      report.onlyOnCard += 1;
      if (report.sampleDiffs.length < 5) report.sampleDiffs.push(`${card.title}: no sale, card holds ${JSON.stringify(raw)}`);
    }
  }

  const summary: CardMoneyAuditSummary = {
    cards: cards.length,
    cardsWithSale: withSale.length,
    cardsWithoutSale: cards.length - withSale.length,
    cardsWithAnyDifference: cardsWithAnyDiff,
    valuesOutsideCardEnum: outsideEnum,
    fields: reports,
  };

  return summary;
}

export function formatCardMoneyAudit(summary: CardMoneyAuditSummary): string {
  const lines: string[] = [];
  lines.push(`cards: ${summary.cards} (with a sale: ${summary.cardsWithSale}, without: ${summary.cardsWithoutSale})`);
  lines.push(`cards where a card value disagrees with the sale: ${summary.cardsWithAnyDifference}`);
  lines.push(`values the card holds that its own enum does not allow: ${summary.valuesOutsideCardEnum.length}${summary.valuesOutsideCardEnum.length ? ` -> ${summary.valuesOutsideCardEnum.slice(0, 5).join("; ")}` : ""}`);
  lines.push("");
  lines.push(["field".padEnd(22), "holds".padStart(7), "matches".padStart(9), "differs".padStart(9), "only on card".padStart(13)].join(" "));
  for (const report of summary.fields) {
    lines.push([
      report.field.padEnd(22),
      String(report.holding).padStart(7),
      String(report.matches).padStart(9),
      String(report.differs).padStart(9),
      String(report.onlyOnCard).padStart(13),
    ].join(" "));
  }
  const withDiffs = summary.fields.filter((report) => report.sampleDiffs.length);
  if (withDiffs.length) {
    lines.push("");
    lines.push("samples:");
    for (const report of withDiffs) {
      for (const sample of report.sampleDiffs) lines.push(`  ${report.field}: ${sample}`);
    }
  }
  return lines.join("\n");
}
