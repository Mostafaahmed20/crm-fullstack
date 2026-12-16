/**
 * The card is the request and the sales intent. The sale (order) is the money.
 *
 * Accounting state lives on the order: the handoff, the receive and the close all write it, and
 * the card only carries a copy so the pipeline can show it. Letting a card PATCH write the copy
 * made two truths for one fact, and the case could read "Sent to accounting" while the sale was
 * still not handed over.
 */
export const ACCOUNTING_DERIVED_CARD_FIELDS = [
  "accountingStatus",
  "accountingReference",
  "accountingNotes",
] as const;

/**
 * Money fields the card no longer owns. They were copies of the sale's facts and they drifted, so
 * the card PATCH refuses them outright instead of letting mongoose drop them silently: a write that
 * looks accepted and changes nothing is worse than a clear refusal.
 */
export const REMOVED_CARD_MONEY_FIELDS = [
  "paymentStatus",
  "coveringStatus",
  "sellToAgency",
  "netPaidToHotel",
  "serviceOrders",
] as const;

function comparable(value: unknown): string {
  if (value === undefined || value === null || value === "") return "";
  if (typeof value === "number") return String(value);
  if (value instanceof Date) return value.toISOString();
  const asNumber = Number(value);
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(asNumber)) return String(asNumber);
  return String(value);
}

function currentValue(current: Record<string, any>, field: string): unknown {
  if (typeof current?.get === "function") return current.get(field);
  return current?.[field];
}

/** Which of `fields` the update would actually change. Unchanged values are always allowed. */
export function getChangedFields(
  updates: Record<string, unknown>,
  current: Record<string, any>,
  fields: readonly string[]
): string[] {
  return fields.filter((field) =>
    Object.prototype.hasOwnProperty.call(updates, field)
    && comparable(updates[field]) !== comparable(currentValue(current, field))
  );
}

export function getChangedDerivedCardFields(updates: Record<string, unknown>, current: Record<string, any>): string[] {
  return getChangedFields(updates, current, ACCOUNTING_DERIVED_CARD_FIELDS);
}

/** Which removed money fields a write tried to set. Any of them is a refusal. */
export function getAttemptedRemovedCardMoneyFields(updates: Record<string, unknown>): string[] {
  // `undefined` is not a write: it is what a caller that spread an optional value sends, and
  // refusing it would turn a harmless payload into an error.
  return REMOVED_CARD_MONEY_FIELDS.filter(
    (field) => Object.prototype.hasOwnProperty.call(updates, field) && updates[field] !== undefined
  );
}

/** What the case form should show for a card that has a sale: the sale decides paid or not. */
export function cardPaymentStatusFromOrder(order: { customerTotal?: number; amountPaid?: number } | null | undefined): string {
  if (!order) return "";
  const total = Number(order.customerTotal || 0);
  const paid = Number(order.amountPaid || 0);
  if (total > 0 && paid + 0.009 >= total) return "Paid";
  if (paid > 0) return "Partially paid";
  return "Pending";
}
