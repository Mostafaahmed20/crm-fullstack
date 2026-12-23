import type { BoardRole } from "../models/Board.js";

export const BOARD_ROLE_HIERARCHY: Record<BoardRole, number> = {
  admin: 4,
  member: 3,
  guest: 2,
  observer: 1,
};

export type AppUserAccessShape = {
  role?: "user" | "admin" | string;
  canViewAllAnalytics?: boolean;
} | null | undefined;

export const WORKFLOW_ROLES = ["sales", "operations", "accounting"] as const;
export type WorkflowRole = (typeof WORKFLOW_ROLES)[number];

/**
 * What an account with no departments recorded can do.
 *
 * It used to be all three, which made every account created before departments existed a full
 * accountant over every board's handed-over sales: it could receive a sale and close it. Accounting
 * is the one department that reaches money across boards, so it is never implied.
 */
export const LEGACY_WORKFLOW_ROLES: WorkflowRole[] = ["sales", "operations"];

export function normalizeWorkflowRoles(value: unknown, globalRole?: unknown): WorkflowRole[] {
  if (normalizeUserRole(globalRole) === "admin") return [...WORKFLOW_ROLES];
  if (!Array.isArray(value)) return [...LEGACY_WORKFLOW_ROLES];
  return [...new Set(value.filter((role): role is WorkflowRole =>
    typeof role === "string" && (WORKFLOW_ROLES as readonly string[]).includes(role.trim().toLowerCase())
  ).map((role) => role.trim().toLowerCase() as WorkflowRole))];
}

export function hasWorkflowRole(user: { role?: unknown; workflowRoles?: unknown } | null | undefined, required: WorkflowRole): boolean {
  return normalizeWorkflowRoles(user?.workflowRoles, user?.role).includes(required);
}

/**
 * A demo account is an ordinary account that only ever reaches demo records. It is never an admin,
 * whatever else the record says, so it cannot open the Users page or touch real client data.
 */
export function isDemoRole(role: unknown): boolean {
  return typeof role === "string" && role.trim().toLowerCase() === "demo";
}

export function normalizeUserRole(role: unknown): "user" | "admin" {
  if (typeof role !== "string") return "user";
  return role.trim().toLowerCase() === "admin" ? "admin" : "user";
}

export function isGlobalAdmin(user: AppUserAccessShape): boolean {
  return normalizeUserRole(user?.role) === "admin";
}

export function canViewAllAnalytics(user: AppUserAccessShape): boolean {
  return isGlobalAdmin(user) && Boolean(user?.canViewAllAnalytics);
}

export function getBoardRole(board: any, userId: string): BoardRole | null {
  const members = (board?.members || []) as any[];
  const modernFormat = members.length > 0 && members[0]?.user !== undefined;
  const ownsBoard = Boolean(userId) && String(board?.owner) === String(userId);

  if (modernFormat) {
    const entry = members.find((m) => String(m.user) === String(userId));
    if (entry?.role) return entry.role as BoardRole;
  } else if (members.some((m) => String(m) === String(userId))) {
    return ownsBoard ? "admin" : "member";
  }

  // Owning the board is admin on it, listed as a member or not.
  return ownsBoard ? "admin" : null;
}

/**
 * The role a person acts with on a board. A global admin and the board's owner always act as
 * admin, whatever the member list says; everyone else gets exactly the role they were given.
 */
export function resolveBoardRole(
  board: any,
  user: { id?: string; role?: unknown } | null | undefined,
  userId?: string
): BoardRole {
  if (isGlobalAdmin(user as AppUserAccessShape)) return "admin";
  const id = userId || user?.id;
  const stored = id ? getBoardRole(board, id) : null;
  return stored || "observer";
}

export function isBoardMember(board: any, userId: string): boolean {
  return Boolean(getBoardRole(board, userId));
}

export function hasBoardRoleAtLeast(boardRole: BoardRole | null, minRole: BoardRole): boolean {
  if (!boardRole) return false;
  return (BOARD_ROLE_HIERARCHY[boardRole] || 0) >= (BOARD_ROLE_HIERARCHY[minRole] || 0);
}
