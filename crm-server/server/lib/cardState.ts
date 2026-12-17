/**
 * One case, one state.
 *
 * A case carries two state fields: `status` is what the card form edits and `salesStage` is what the
 * list, the counters and the filters read. They were written independently, so a case could read
 * Cancelled on the card and still sit in "New" in the list and the header count.
 *
 * These two maps keep them equal on every write. `status` is the richer field, so it wins when both
 * arrive; a write that carries only one of them fills the other in.
 */
export const CARD_SALES_STAGES = ["New", "Contacted", "Qualified", "Quoted", "Follow-up", "Won", "Lost"] as const;
export type CardSalesStage = (typeof CARD_SALES_STAGES)[number];

const STATUS_TO_STAGE: Record<string, CardSalesStage> = {
  New: "New",
  Open: "New",
  Requested: "New",
  "In Progress": "Contacted",
  Pending: "Contacted",
  "Pending Supplier": "Contacted",
  "Pending Client": "Follow-up",
  Quoted: "Quoted",
  Optioned: "Quoted",
  Confirmed: "Won",
  Reconfirmed: "Won",
  "In-house": "Won",
  Completed: "Won",
  Closed: "Won",
  Cancelled: "Lost",
};

const STAGE_TO_STATUS: Record<CardSalesStage, string> = {
  New: "New",
  Contacted: "In Progress",
  Qualified: "In Progress",
  Quoted: "Quoted",
  "Follow-up": "Pending Client",
  Won: "Completed",
  Lost: "Cancelled",
};

export function salesStageFromStatus(status: unknown): CardSalesStage | undefined {
  const key = String(status ?? "").trim();
  return STATUS_TO_STAGE[key];
}

export function statusFromSalesStage(stage: unknown): string | undefined {
  const key = String(stage ?? "").trim() as CardSalesStage;
  return STAGE_TO_STATUS[key];
}

/**
 * The pair to write for a card update. Returns only the fields that have to follow the one the
 * caller sent; a value the caller sent is never overwritten.
 */
export function syncCardState(input: { status?: unknown; salesStage?: unknown }): {
  status?: string;
  salesStage?: CardSalesStage;
} {
  const hasStatus = typeof input.status === "string" && input.status.trim() !== "";
  const hasStage = typeof input.salesStage === "string" && input.salesStage.trim() !== "";

  if (hasStatus) {
    const stage = salesStageFromStatus(input.status);
    return {
      status: String(input.status).trim(),
      ...(hasStage || !stage ? {} : { salesStage: stage }),
    };
  }
  if (hasStage) {
    const status = statusFromSalesStage(input.salesStage);
    return {
      salesStage: String(input.salesStage).trim() as CardSalesStage,
      ...(status ? { status } : {}),
    };
  }
  return {};
}
