import { API_URL, IS_PROD, getAuthHeaders, handleResponse } from "./http";

export const activityApi = {
  getBoardActivity: async (
    boardId: string,
    params?: { listId?: string; cardId?: string; limit?: number }
  ) => {
    const query = new URLSearchParams();
    if (params?.listId) query.set("listId", params.listId);
    if (params?.cardId) query.set("cardId", params.cardId);
    if (params?.limit) query.set("limit", String(params.limit));
    const qs = query.toString();
    const response = await fetch(
      `${API_URL}/api/boards/${boardId}/activity${qs ? `?${qs}` : ""}`,
      {
        headers: getAuthHeaders(),
      }
    );
    return handleResponse(response);
  },
};

// Board Chat API
export const chatApi = {
  getMessages: async (boardId: string, params?: { limit?: number; before?: string }) => {
    const query = new URLSearchParams();
    if (params?.limit) query.set("limit", String(params.limit));
    if (params?.before) query.set("before", params.before);
    const qs = query.toString();
    const response = await fetch(
      `${API_URL}/api/boards/${boardId}/messages${qs ? `?${qs}` : ""}`,
      { headers: getAuthHeaders() }
    );
    return handleResponse(response);
  },

  createMessage: async (boardId: string, body: string) => {
    const response = await fetch(`${API_URL}/api/boards/${boardId}/messages`, {
      method: "POST",
      headers: getAuthHeaders(),
      body: JSON.stringify({ body }),
    });
    return handleResponse(response);
  },
};

// Types
