import { normalizeUserRole } from "./accessControl.js";

/**
 * Who may change a case.
 *
 * Everyone signed in can read any case; changing one is a narrower right. It belongs to the person
 * who owns it (the agent, or whoever created it), the people they deliberately added to it, and a
 * system admin. A board admin is not automatically an editor: running the board is not the same as
 * owning the case, and the owner decides who else may touch it.
 *
 * Read access is deliberately untouched: this decides edits, not visibility.
 */
export type CardAccessActor = { id: string; role?: string | null };
export type CardAccessCard = {
  creator?: unknown;
  agent?: unknown;
  editors?: Array<{ user?: unknown }> | null;
};

function sameUser(value: unknown, userId: string): boolean {
  if (!value || !userId) return false;
  const id = typeof value === "object" && value !== null && "_id" in (value as any)
    ? (value as any)._id
    : value;
  return String(id) === String(userId);
}

/** The person the case belongs to: the agent on it, or whoever created it. */
export function isCardOwner(card: CardAccessCard | null | undefined, userId: string): boolean {
  if (!card || !userId) return false;
  return sameUser(card.agent, userId) || sameUser(card.creator, userId);
}

/** Someone the owner added to this case. */
export function isGrantedEditor(card: CardAccessCard | null | undefined, userId: string): boolean {
  if (!card || !userId) return false;
  return (card.editors || []).some((entry) => sameUser(entry?.user, userId));
}

export function canEditCard(card: CardAccessCard | null | undefined, actor: CardAccessActor): boolean {
  if (!card || !actor?.id) return false;
  if (normalizeUserRole(actor.role) === "admin") return true;
  return isCardOwner(card, actor.id) || isGrantedEditor(card, actor.id);
}

/** Only the owner and an admin hand out or take back edit rights on a case. */
export function canManageCardAccess(card: CardAccessCard | null | undefined, actor: CardAccessActor): boolean {
  if (!card || !actor?.id) return false;
  if (normalizeUserRole(actor.role) === "admin") return true;
  return isCardOwner(card, actor.id);
}

/** What the client needs to render the case read-only and offer the access panel. */
export function cardAccessPayload(card: CardAccessCard | null | undefined, actor: CardAccessActor) {
  return {
    canEdit: canEditCard(card, actor),
    canManageAccess: canManageCardAccess(card, actor),
    isOwner: isCardOwner(card, actor?.id || ""),
  };
}

export const CARD_READ_ONLY_MESSAGE =
  "This case is read-only for you. Only its owner and the people they add can change it.";
