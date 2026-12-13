/**
 * One place for the things every API call needs: the base URL, the auth header,
 * and turning a failed response into an Error with the server's message.
 *
 * New feature API modules import from here instead of repeating fetch plumbing.
 */

export const API_URL = import.meta.env.VITE_API_URL || "";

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

export async function readErrorMessage(response: Response, fallback: string): Promise<string> {
  const body = await response.json().catch(() => null);
  const message = typeof body?.message === "string" ? body.message : "";
  return message || fallback;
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
    throw new ApiError(await readErrorMessage(response, fallbackError), response.status);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}
