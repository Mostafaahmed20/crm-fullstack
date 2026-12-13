type UserLike = {
  role?: string | null;
  canViewAllAnalytics?: boolean | null;
} | null | undefined;

export function isGlobalAdmin(user: UserLike): boolean {
  return String(user?.role || "").toLowerCase() === "admin";
}

export function canManageGlobalUsers(user: UserLike): boolean {
  return isGlobalAdmin(user);
}

export function canAccessAnalytics(user: UserLike): boolean {
  return isGlobalAdmin(user) && Boolean(user?.canViewAllAnalytics);
}

type WorkflowUserLike = {
  role?: string | null;
  workflowRoles?: Array<"sales" | "operations" | "accounting">;
} | null | undefined;

export function canAccessAccounting(user: WorkflowUserLike): boolean {
  if (isGlobalAdmin(user)) return true;
  return Boolean(user?.workflowRoles?.includes("accounting"));
}
