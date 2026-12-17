import { Board } from "../models/Board.js";
import { List } from "../models/List.js";
import { Card } from "../models/Card.js";
import { Order } from "../models/Order.js";
import { OrderPayment } from "../models/OrderPayment.js";
import { normalizeUserRole, normalizeWorkflowRoles } from "./accessControl.js";

/**
 * Who is asking for a sale.
 *
 * A board member reaches the sales that live on their board. Accounting is a department, not a
 * board membership: the accountant has to reach every sale that has been handed over, wherever
 * the board sits, otherwise the handoff means nothing.
 */
export type OrderActor = {
  id: string;
  role?: string | null;
  workflowRoles?: unknown;
};

/** The accounting states a sale leaves `not_ready` for. Those are the ones accounting may see. */
export const ACCOUNTING_VISIBLE_STATUSES = ["sent", "received", "closed"] as const;

export function orderActor(req: {
  userId?: string;
  user?: { id?: string; role?: string; workflowRoles?: unknown } | null;
}): OrderActor {
  return {
    id: String(req.user?.id || req.userId || ""),
    role: req.user?.role,
    workflowRoles: req.user?.workflowRoles,
  };
}

export function isAccountingActor(actor: OrderActor): boolean {
  if (normalizeUserRole(actor.role) === "admin") return true;
  return normalizeWorkflowRoles(actor.workflowRoles, actor.role).includes("accounting");
}

/**
 * The order filter for one actor. Kept pure so the rule can be tested without a database.
 *
 * Accounting reaches two kinds of sale without a board membership: the ones handed over, and the
 * ones holding a client transfer that is waiting for an accountant to verify it. The second one
 * matters because the deposit is verified before the handoff, never after.
 */
export function buildOrderAccessFilter(
  actor: OrderActor,
  boardIds: unknown[] = [],
  cardIds: unknown[] = [],
  pendingPaymentOrderIds: unknown[] = []
): Record<string, unknown> {
  // The owner of the CRM sees every sale and every payment. Nobody else's reach changes: an
  // employee still sees only the sales on their boards and the ones accounting was handed.
  if (normalizeUserRole(actor.role) === "admin") return {};
  const clauses: Record<string, unknown>[] = [
    { ownerId: actor.id },
    { sourceBoardId: { $in: boardIds } },
    { sourceCardId: { $in: cardIds } },
  ];
  if (isAccountingActor(actor)) {
    clauses.push({ accountingStatus: { $in: [...ACCOUNTING_VISIBLE_STATUSES] } });
    if (pendingPaymentOrderIds.length) {
      clauses.push({ _id: { $in: pendingPaymentOrderIds } });
    }
  }
  return { $or: clauses };
}

export async function getAccessibleOrderFilter(actor: OrderActor | string) {
  const resolved: OrderActor = typeof actor === "string" ? { id: actor } : actor;
  const boards = await Board.find({
    $or: [
      { owner: resolved.id },
      { members: { $elemMatch: { user: resolved.id, role: { $in: ["admin", "member"] } } } },
    ],
  }).select("_id").lean();
  const boardIds = boards.map((board) => board._id);
  const lists = boardIds.length ? await List.find({ board: { $in: boardIds } }).select("_id").lean() : [];
  const linkedCards = lists.length
    ? await Card.find({ list: { $in: lists.map((list) => list._id) } }).select("_id").lean()
    : [];
  const pendingPaymentOrderIds = isAccountingActor(resolved)
    ? await OrderPayment.find({ status: "pending" }).distinct("orderId")
    : [];
  return buildOrderAccessFilter(
    resolved,
    boardIds,
    linkedCards.map((card) => card._id),
    pendingPaymentOrderIds
  );
}

export async function findAccessibleOrder(orderId: string, actor: OrderActor | string) {
  const filter = await getAccessibleOrderFilter(actor);
  return Order.findOne({ _id: orderId, ...filter });
}
