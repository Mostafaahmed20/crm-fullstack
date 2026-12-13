/**
 * Shared HTTP plumbing for the domain API modules.
 *
 * One place for the base URL, the auth header and the error shape, so a change to
 * how we authenticate or report failures happens once instead of in every screen.
 */

export const API_URL = import.meta.env.VITE_API_URL || "";
export const IS_PROD = import.meta.env.PROD;

export type BoardRole = "admin" | "member" | "observer" | "guest";

export function getAuthHeaders(): HeadersInit {
  const token = localStorage.getItem("token");
  return {
    "Content-Type": "application/json",
    ...(token && { Authorization: `Bearer ${token}` }),
  };
}

export async function handleResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const error = await response.json().catch(() => ({ message: "Request failed" }));
    throw new Error(error.message || "Request failed");
  }
  return response.json();
}

export function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const token = localStorage.getItem("token");
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  };
}

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export async function requestJson<T>(path: string, init: RequestInit = {}, fallbackError = "Request failed"): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: authHeaders({
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...((init.headers as Record<string, string>) || {}),
    }),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new ApiError(typeof body?.message === "string" ? body.message : fallbackError, response.status);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}
