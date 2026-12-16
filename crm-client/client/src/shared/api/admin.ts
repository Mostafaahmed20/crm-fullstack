import { API_URL, IS_PROD, getAuthHeaders, handleResponse } from "./http";

import type { Card } from "./boardTypes";

export type GlobalUserRole = "admin" | "user";

export type WorkflowDepartment = "sales" | "operations" | "accounting";

export type AdminUserRecord = {
  _id: string;
  username: string;
  email: string;
  role: GlobalUserRole;
  /** Undefined on a legacy account: it keeps every department until an admin assigns them. */
  workflowRoles?: WorkflowDepartment[];
  canViewAllAnalytics: boolean;
  emailVerified?: boolean;
  /** An admin can switch an account off without deleting it. */
  isActive?: boolean;
  /** True while the account still carries a temporary password an admin handed out. */
  mustChangePassword?: boolean;
  createdAt?: string;
  updatedAt?: string;
};

function normalizeAdminUserRecord(input: any): AdminUserRecord {
  return {
    _id: String(input?._id || ""),
    username: String(input?.username || "Unknown"),
    email: String(input?.email || ""),
    role: String(input?.role || "user").toLowerCase() === "admin" ? "admin" : "user",
    workflowRoles: Array.isArray(input?.workflowRoles)
      ? input.workflowRoles.filter((role: unknown): role is WorkflowDepartment =>
          typeof role === "string" && ["sales", "operations", "accounting"].includes(role)
        )
      : undefined,
    canViewAllAnalytics: Boolean(input?.canViewAllAnalytics),
    emailVerified: typeof input?.emailVerified === "boolean" ? input.emailVerified : undefined,
    isActive: typeof input?.isActive === "boolean" ? input.isActive : undefined,
    mustChangePassword: typeof input?.mustChangePassword === "boolean" ? input.mustChangePassword : undefined,
    createdAt: typeof input?.createdAt === "string" ? input.createdAt : undefined,
    updatedAt: typeof input?.updatedAt === "string" ? input.updatedAt : undefined,
  };
}

export type AdminTicketsSortBy =
  | "updatedAt"
  | "createdAt"
  | "priority"
  | "status"
  | "group"
  | "board"
  | "list";

export type SortDir = "asc" | "desc";

export type AdminTicketListMeta = {
  _id: string;
  title: string;
  board?: string;
  archived?: boolean;
  position?: number;
};

export type AdminTicketBoardMeta = {
  _id: string;
  title: string;
};

export type AdminTicketCard = Card & {
  createdAt?: string;
  updatedAt?: string;
};

export type AdminTicketListItem = {
  card: AdminTicketCard;
  board: AdminTicketBoardMeta;
  listMeta: AdminTicketListMeta;
};

export type AdminTicketsFilters = {
  page?: number;
  limit?: number;
  q?: string;
  status?: string;
  priority?: string;
  group?: string;
  boardId?: string;
  listId?: string;
  agentId?: string;
  includeArchived?: boolean;
  includeClosed?: boolean;
  sortBy?: AdminTicketsSortBy;
  sortDir?: SortDir;
};

export type AdminTicketsResponse = {
  scope: string;
  items: AdminTicketListItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNext: boolean;
  };
  filters: Record<string, unknown>;
};

export type AdminTicketDetailResponse = {
  card: AdminTicketCard;
  list: AdminTicketListMeta;
  board: AdminTicketBoardMeta;
};

type ApiErrorWithStatus = Error & { status?: number };

function buildQueryParams(params: AdminTicketsFilters = {}) {
  const q = new URLSearchParams();
  const add = (key: string, value: unknown) => {
    if (value === undefined || value === null || value === "") return;
    q.set(key, String(value));
  };

  add("page", params.page);
  add("limit", params.limit);
  add("q", params.q);
  add("status", params.status);
  add("priority", params.priority);
  add("group", params.group);
  add("boardId", params.boardId);
  add("listId", params.listId);
  add("agentId", params.agentId);
  if (typeof params.includeArchived === "boolean") add("includeArchived", params.includeArchived);
  if (typeof params.includeClosed === "boolean") add("includeClosed", params.includeClosed);
  add("sortBy", params.sortBy);
  add("sortDir", params.sortDir);
  return q;
}

async function handleAdminTicketsResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const payload = await response.json().catch(() => ({ message: "Request failed" }));
    const message =
      response.status === 401
        ? payload.message || "Session expired. Please log in again."
        : response.status === 403
          ? payload.message || "You are not allowed to access admin tickets."
          : response.status === 400
            ? payload.message || "Invalid admin tickets filter."
            : payload.message || "Request failed";
    const error = new Error(message) as ApiErrorWithStatus;
    error.status = response.status;
    throw error;
  }
  return response.json();
}

function normalizeAdminTicketBoardMeta(input: any): AdminTicketBoardMeta {
  return {
    _id: String(input?._id || input?.id || ""),
    title: String(input?.title || "Unknown board"),
  };
}

function normalizeAdminTicketListMeta(input: any): AdminTicketListMeta {
  return {
    _id: String(input?._id || input?.id || ""),
    title: String(input?.title || "Unknown list"),
    board: typeof input?.board === "string" ? input.board : input?.board?._id ? String(input.board._id) : undefined,
    archived: typeof input?.archived === "boolean" ? input.archived : undefined,
    position: typeof input?.position === "number" ? input.position : undefined,
  };
}

function normalizeAdminTicketCard(input: any): AdminTicketCard {
  return {
    ...(input || {}),
    _id: String(input?._id || input?.id || ""),
    title: String(input?.title || "Untitled ticket"),
    createdAt: typeof input?.createdAt === "string" ? input.createdAt : undefined,
    updatedAt: typeof input?.updatedAt === "string" ? input.updatedAt : undefined,
  } as AdminTicketCard;
}

function normalizeAdminTicketListItem(input: any): AdminTicketListItem {
  const card = normalizeAdminTicketCard(input?.card || input);
  const board = normalizeAdminTicketBoardMeta(input?.board || input?.boardMeta || {});
  const listMeta = normalizeAdminTicketListMeta(input?.listMeta || input?.list || {});
  return { card, board, listMeta };
}

function normalizeAdminTicketsResponse(input: any, params?: AdminTicketsFilters): AdminTicketsResponse {
  const itemsRaw = Array.isArray(input?.items) ? input.items : Array.isArray(input) ? input : [];
  const paginationRaw = input?.pagination || {};
  const page = Number(paginationRaw.page ?? params?.page ?? 1) || 1;
  const limit = Number(paginationRaw.limit ?? params?.limit ?? 25) || 25;
  const total = Number(paginationRaw.total ?? itemsRaw.length) || 0;
  const totalPages = Number(paginationRaw.totalPages ?? Math.max(1, Math.ceil(total / Math.max(1, limit)))) || 1;
  const hasNext = typeof paginationRaw.hasNext === "boolean" ? paginationRaw.hasNext : page < totalPages;
  return {
    scope: String(input?.scope || "global-admin"),
    items: itemsRaw.map(normalizeAdminTicketListItem),
    pagination: { page, limit, total, totalPages, hasNext },
    filters: input?.filters && typeof input.filters === "object" ? input.filters : {},
  };
}

function normalizeAdminTicketDetailResponse(input: any): AdminTicketDetailResponse {
  return {
    card: normalizeAdminTicketCard(input?.card || {}),
    list: normalizeAdminTicketListMeta(input?.list || input?.listMeta || {}),
    board: normalizeAdminTicketBoardMeta(input?.board || {}),
  };
}

export const adminUserApi = {
  getAll: async () => {
    const response = await fetch(`${API_URL}/api/users/admin/users`, {
      headers: getAuthHeaders(),
    });
    const raw = await handleResponse<any>(response);
    const items = Array.isArray(raw) ? raw : Array.isArray(raw?.users) ? raw.users : [];
    return items.map(normalizeAdminUserRecord);
  },

  setRole: async (userId: string, role: GlobalUserRole) => {
    const response = await fetch(`${API_URL}/api/users/admin/${encodeURIComponent(userId)}/role`, {
      method: "PATCH",
      headers: getAuthHeaders(),
      body: JSON.stringify({ role }),
    });
    const raw = await handleResponse<any>(response);
    return raw?.user ? normalizeAdminUserRecord(raw.user) : normalizeAdminUserRecord(raw);
  },

  setAnalyticsAccess: async (userId: string, canViewAllAnalytics: boolean) => {
    const response = await fetch(`${API_URL}/api/users/admin/${encodeURIComponent(userId)}/analytics-access`, {
      method: "PATCH",
      headers: getAuthHeaders(),
      body: JSON.stringify({ canViewAllAnalytics }),
    });
    const raw = await handleResponse<any>(response);
    return raw?.user ? normalizeAdminUserRecord(raw.user) : normalizeAdminUserRecord(raw);
  },

  /**
   * Hand an account a temporary password. The plain value comes back in this one response and is
   * never readable again, so the page has to show it to the admin immediately.
   */
  resetPassword: async (userId: string): Promise<{ temporaryPassword: string; user: AdminUserRecord }> => {
    const response = await fetch(`${API_URL}/api/users/admin/${encodeURIComponent(userId)}/reset-password`, {
      method: "POST",
      headers: getAuthHeaders(),
    });
    const raw = await handleResponse<any>(response);
    return {
      temporaryPassword: String(raw?.temporaryPassword || ""),
      user: normalizeAdminUserRecord(raw?.user ?? raw),
    };
  },

  /** Switch an account on or off: an off account cannot sign in, and nothing it owns is deleted. */
  setActive: async (userId: string, isActive: boolean) => {
    const response = await fetch(`${API_URL}/api/users/admin/${encodeURIComponent(userId)}/active`, {
      method: "PATCH",
      headers: getAuthHeaders(),
      body: JSON.stringify({ isActive }),
    });
    const raw = await handleResponse<any>(response);
    return raw?.user ? normalizeAdminUserRecord(raw.user) : normalizeAdminUserRecord(raw);
  },

  /** Departments are what let an accountant reach the sales handed over to accounting. */
  setWorkflowRoles: async (userId: string, workflowRoles: WorkflowDepartment[]) => {
    const response = await fetch(`${API_URL}/api/users/admin/${encodeURIComponent(userId)}/workflow-roles`, {
      method: "PATCH",
      headers: getAuthHeaders(),
      body: JSON.stringify({ workflowRoles }),
    });
    const raw = await handleResponse<any>(response);
    return raw?.user ? normalizeAdminUserRecord(raw.user) : normalizeAdminUserRecord(raw);
  },
};

export const adminTicketsApi = {
  getAll: async (params: AdminTicketsFilters = {}) => {
    const search = buildQueryParams(params).toString();
    const response = await fetch(`${API_URL}/api/admin/tickets${search ? `?${search}` : ""}`, {
      headers: getAuthHeaders(),
    });
    const raw = await handleAdminTicketsResponse<any>(response);
    return normalizeAdminTicketsResponse(raw, params);
  },

  getById: async (cardId: string) => {
    const response = await fetch(`${API_URL}/api/admin/tickets/${encodeURIComponent(cardId)}`, {
      headers: getAuthHeaders(),
    });
    const raw = await handleAdminTicketsResponse<any>(response);
    return normalizeAdminTicketDetailResponse(raw);
  },
};

// Board API
