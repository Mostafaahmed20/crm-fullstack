import { useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { Shield, RefreshCw, Search } from "lucide-react";
import { toast } from "sonner";
import SidebarRail from "@/components/SidebarRail";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/contexts/AuthContext";
import { adminUserApi, AdminUserRecord, GlobalUserRole } from "@/lib/api";
import { canManageGlobalUsers } from "@/lib/authz";

type PendingAction = "role" | "workflow" | "analytics" | "active" | "password";
const WORKFLOW_ROLES = ["sales", "operations", "accounting"] as const;

export default function AdminUsersWorkspace() {
  const [, setLocation] = useLocation();
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();
  const [rows, setRows] = useState<AdminUserRecord[]>([]);
  const [search, setSearch] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [pending, setPending] = useState<Record<string, PendingAction | undefined>>({});

  useEffect(() => {
    if (!authLoading && !isAuthenticated) setLocation("/login");
  }, [authLoading, isAuthenticated, setLocation]);

  useEffect(() => {
    if (!authLoading && isAuthenticated && !canManageGlobalUsers(user)) {
      setLocation("/dashboard");
    }
  }, [authLoading, isAuthenticated, user, setLocation]);

  useEffect(() => {
    if (!authLoading && isAuthenticated && canManageGlobalUsers(user)) {
      void loadUsers();
    }
  }, [authLoading, isAuthenticated, user?._id]);

  const loadUsers = async (refresh = false) => {
    try {
      if (refresh) setIsRefreshing(true);
      else setIsLoading(true);
      const data = await adminUserApi.getAll();
      setRows(
        [...data].sort((a, b) => {
          if (a.role !== b.role) return a.role === "admin" ? -1 : 1;
          return a.username.localeCompare(b.username);
        })
      );
    } catch (error: any) {
      toast.error(error?.message || "Failed to load users");
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((row) =>
      [row.username, row.email, row.role, row.canViewAllAnalytics ? "analytics" : ""]
        .map((v) => String(v || "").toLowerCase())
        .some((v) => v.includes(q))
    );
  }, [rows, search]);

  const [temporaryPassword, setTemporaryPassword] = useState<{ username: string; email: string; password: string } | null>(null);

  const setPendingAction = (userId: string, action?: PendingAction) =>
    setPending((prev) => ({ ...prev, [userId]: action }));

  const updateRow = (nextRow: AdminUserRecord) => {
    setRows((prev) =>
      prev
        .map((row) => (row._id === nextRow._id ? { ...row, ...nextRow } : row))
        .sort((a, b) => {
          if (a.role !== b.role) return a.role === "admin" ? -1 : 1;
          return a.username.localeCompare(b.username);
        })
    );
  };

  const handleRoleChange = async (target: AdminUserRecord, role: GlobalUserRole) => {
    if (target.role === role) return;
    setPendingAction(target._id, "role");
    try {
      const updated = await adminUserApi.setRole(target._id, role);
      updateRow(updated);
      toast.success(`Role updated for ${target.username}`);
    } catch (error: any) {
      toast.error(error?.message || "Failed to update role");
    } finally {
      setPendingAction(target._id);
    }
  };

  const handleAnalyticsToggle = async (target: AdminUserRecord, nextValue: boolean) => {
    if (target.canViewAllAnalytics === nextValue) return;
    setPendingAction(target._id, "analytics");
    try {
      const updated = await adminUserApi.setAnalyticsAccess(target._id, nextValue);
      updateRow(updated);
      toast.success(`Analytics access ${nextValue ? "enabled" : "disabled"} for ${target.username}`);
    } catch (error: any) {
      toast.error(error?.message || "Failed to update analytics access");
    } finally {
      setPendingAction(target._id);
    }
  };

  const handleResetPassword = async (target: AdminUserRecord) => {
    setPendingAction(target._id, "password");
    try {
      const result = await adminUserApi.resetPassword(target._id);
      updateRow(result.user);
      setTemporaryPassword({ username: target.username, email: target.email, password: result.temporaryPassword });
      toast.success(`Temporary password set for ${target.username}`);
    } catch (error: any) {
      toast.error(error?.message || "Failed to reset the password");
    } finally {
      setPendingAction(target._id);
    }
  };

  const handleActiveToggle = async (target: AdminUserRecord, nextValue: boolean) => {
    if ((target.isActive !== false) === nextValue) return;
    setPendingAction(target._id, "active");
    try {
      const updated = await adminUserApi.setActive(target._id, nextValue);
      updateRow(updated);
      toast.success(`Account ${nextValue ? "switched on" : "switched off"} for ${target.username}`);
    } catch (error: any) {
      toast.error(error?.message || "Failed to update the account");
    } finally {
      setPendingAction(target._id);
    }
  };

  const handleWorkflowRoleToggle = async (target: AdminUserRecord, role: (typeof WORKFLOW_ROLES)[number]) => {
    const current = target.workflowRoles || [];
    const next = current.includes(role) ? current.filter((value) => value !== role) : [...current, role];
    setPendingAction(target._id, "workflow");
    try {
      const updated = await adminUserApi.setWorkflowRoles(target._id, next);
      updateRow(updated);
      toast.success(`Department access updated for ${target.username}`);
    } catch (error: any) {
      toast.error(error?.message || "Failed to update department access");
    } finally {
      setPendingAction(target._id);
    }
  };

  if (!authLoading && isAuthenticated && !canManageGlobalUsers(user)) {
    return null;
  }

  return (
    <div className="min-h-screen bg-[#F5F7FB] dark:bg-slate-950 flex text-slate-900 dark:text-slate-100">
      <SidebarRail />
      <div className="flex-1 p-6">
        <div className="mx-auto max-w-7xl space-y-6">
          <Card className="bg-white/90 dark:bg-slate-900/90">
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 dark:border-indigo-900/50 dark:bg-indigo-900/20 dark:text-indigo-300">
                    <Shield className="h-3.5 w-3.5" />
                    Global Admin
                  </div>
                  <CardTitle className="text-2xl">User Management</CardTitle>
                  <CardDescription>
                    Manage app access, Sales / Operations / Accounting access, and analytics.
                  </CardDescription>
                </div>
                <Button variant="outline" onClick={() => void loadUsers(true)} disabled={isRefreshing || isLoading}>
                  <RefreshCw className={`h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`} />
                  Refresh
                </Button>
              </div>
            </CardHeader>
          </Card>

          <Card className="bg-white/90 dark:bg-slate-900/90">
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-base">Users</CardTitle>
                  <CardDescription>{filteredRows.length} visible</CardDescription>
                </div>
                <div className="relative w-full max-w-sm">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search by name, email, role..."
                    className="pl-9"
                  />
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <div className="py-8 text-sm text-slate-500 dark:text-slate-400">Loading users...</div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
                  <table className="min-w-full text-sm">
                    <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="px-3 py-2 text-left">User</th>
                        <th className="px-3 py-2 text-left">Email</th>
                        <th className="px-3 py-2 text-left">Role</th>
                        <th className="px-3 py-2 text-left">Departments</th>
                        <th className="px-3 py-2 text-left">Analytics</th>
                        <th className="px-3 py-2 text-left">Access</th>
                        <th className="px-3 py-2 text-left">Updated</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredRows.map((row) => {
                        const rowPending = pending[row._id];
                        const isSelf = row._id === user?._id;
                        return (
                          <tr key={row._id} className="border-t border-slate-100 dark:border-slate-800 align-top">
                            <td className="px-3 py-3">
                              <div className="font-medium">{row.username}</div>
                              {isSelf && <div className="text-xs text-indigo-600 dark:text-indigo-300">You</div>}
                            </td>
                            <td className="px-3 py-3 text-slate-600 dark:text-slate-300">{row.email}</td>
                            <td className="px-3 py-3">
                              <select
                                value={row.role}
                                onChange={(e) => void handleRoleChange(row, e.target.value as GlobalUserRole)}
                                disabled={!!rowPending}
                                className="h-9 rounded-md border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900"
                              >
                                <option value="user">user</option>
                                <option value="admin">admin</option>
                              </select>
                              {rowPending === "role" && (
                                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Saving role...</div>
                              )}
                            </td>
                            <td className="px-3 py-3">
                              <div className="flex flex-col gap-1">
                                {WORKFLOW_ROLES.map((department) => (
                                  <label key={department} className="flex items-center gap-2 text-xs capitalize text-slate-600 dark:text-slate-300">
                                    <input
                                      type="checkbox"
                                      checked={(row.workflowRoles || []).includes(department)}
                                      disabled={!!rowPending || row.role === "admin"}
                                      onChange={() => void handleWorkflowRoleToggle(row, department)}
                                      className="accent-indigo-600"
                                    />
                                    {department}
                                  </label>
                                ))}
                              </div>
                              {row.role === "admin" && <div className="mt-1 text-[11px] text-slate-400">All access (admin)</div>}
                              {rowPending === "workflow" && <div className="mt-1 text-xs text-slate-500">Saving...</div>}
                            </td>
                            <td className="px-3 py-3">
                              <div className="flex items-center gap-2">
                                <Switch
                                  checked={row.canViewAllAnalytics}
                                  onCheckedChange={(checked) => void handleAnalyticsToggle(row, !!checked)}
                                  disabled={!!rowPending}
                                />
                                <span className="text-xs text-slate-500 dark:text-slate-400">
                                  {row.canViewAllAnalytics ? "Allowed" : "Blocked"}
                                </span>
                              </div>
                              {rowPending === "analytics" && (
                                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Saving access...</div>
                              )}
                            </td>
                            <td className="px-3 py-3">
                              <div className="flex items-center gap-2">
                                <Switch
                                  checked={row.isActive !== false}
                                  onCheckedChange={(checked) => void handleActiveToggle(row, !!checked)}
                                  disabled={!!rowPending}
                                />
                                <span className="text-xs text-slate-500 dark:text-slate-400">
                                  {row.isActive !== false ? "Active" : "Off"}
                                </span>
                              </div>
                              {rowPending === "active" && (
                                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Saving...</div>
                              )}
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="mt-2 h-7 px-2 text-xs"
                                onClick={() => void handleResetPassword(row)}
                                disabled={!!rowPending}
                              >
                                Reset password
                              </Button>
                              {row.mustChangePassword && (
                                <div className="mt-1 text-[11px] text-amber-700 dark:text-amber-400">Temporary password</div>
                              )}
                            </td>
                            <td className="px-3 py-3 text-xs text-slate-500 dark:text-slate-400">
                              {row.updatedAt ? new Date(row.updatedAt).toLocaleString() : "--"}
                            </td>
                          </tr>
                        );
                      })}
                      {!filteredRows.length && (
                        <tr>
                          <td colSpan={7} className="px-3 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                            No users found.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* The plain password exists only in this response: it is shown once, here, and never again. */}
      {temporaryPassword && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl dark:bg-slate-900">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Temporary password</h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              For {temporaryPassword.username} ({temporaryPassword.email}). Send it to them now, and ask them to change it
              from Settings once they are in.
            </p>
            <div className="mt-3 flex items-center gap-2">
              <code className="flex-1 select-all rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
                {temporaryPassword.password}
              </code>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  void navigator.clipboard?.writeText(temporaryPassword.password);
                  toast.success("Copied");
                }}
              >
                Copy
              </Button>
            </div>
            <p className="mt-3 text-xs text-amber-700 dark:text-amber-400">
              This is the only time it is shown. It is stored hashed, so it cannot be read again.
            </p>
            <div className="mt-4 flex justify-end">
              <Button type="button" onClick={() => setTemporaryPassword(null)}>Done</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
