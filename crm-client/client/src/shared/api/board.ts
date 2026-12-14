import { API_URL, IS_PROD, getAuthHeaders, handleResponse } from "./http";

import type { BoardRole } from "./http";
import type { Card, CardUpdateData } from "./boardTypes";

export const boardApi = {
  getAll: async () => {
    const response = await fetch(`${API_URL}/api/boards`, {
      headers: getAuthHeaders(),
    });
    return handleResponse(response);
  },

  getById: async (id: string) => {
    const response = await fetch(`${API_URL}/api/boards/${id}`, {
      headers: getAuthHeaders(),
    });
    return handleResponse(response);
  },

  create: async (data: { title: string; description?: string; background?: string; customerProfileId?: string }) => {
    const response = await fetch(`${API_URL}/api/boards`, {
      method: "POST",
      headers: getAuthHeaders(),
      body: JSON.stringify(data),
    });
    return handleResponse(response);
  },

  update: async (id: string, data: { title?: string; description?: string; background?: string }) => {
    const response = await fetch(`${API_URL}/api/boards/${id}`, {
      method: "PATCH",
      headers: getAuthHeaders(),
      body: JSON.stringify(data),
    });
    return handleResponse(response);
  },

  delete: async (id: string) => {
    const response = await fetch(`${API_URL}/api/boards/${id}`, {
      method: "DELETE",
      headers: getAuthHeaders(),
    });
    return handleResponse(response);
  },

  addMember: async (boardId: string, email: string, role: BoardRole = "member") => {
    const response = await fetch(`${API_URL}/api/boards/${boardId}/members`, {
      method: "POST",
      headers: getAuthHeaders(),
      body: JSON.stringify({ email, role }),
    });
    return handleResponse(response);
  },

  updateMemberRole: async (boardId: string, userId: string, role: BoardRole) => {
    const response = await fetch(`${API_URL}/api/boards/${boardId}/members/${userId}`, {
      method: "PATCH",
      headers: getAuthHeaders(),
      body: JSON.stringify({ role }),
    });
    return handleResponse(response);
  },

  removeMember: async (boardId: string, userId: string) => {
    const response = await fetch(`${API_URL}/api/boards/${boardId}/members/${userId}`, {
      method: "DELETE",
      headers: getAuthHeaders(),
    });
    return handleResponse(response);
  },

  getArchivedCards: async (boardId: string) => {
    const response = await fetch(`${API_URL}/api/boards/${boardId}/archived-cards`, {
      headers: getAuthHeaders(),
    });
    return handleResponse(response);
  },

  restoreArchivedCard: async (boardId: string, cardId: string) => {
    const response = await fetch(`${API_URL}/api/boards/${boardId}/archived-cards/${cardId}/restore`, {
      method: "PATCH",
      headers: getAuthHeaders(),
    });
    return handleResponse(response);
  },

  deleteArchivedCard: async (boardId: string, cardId: string) => {
    const response = await fetch(`${API_URL}/api/boards/${boardId}/archived-cards/${cardId}`, {
      method: "DELETE",
      headers: getAuthHeaders(),
    });
    return handleResponse(response);
  },
};

// List API
export const listApi = {
  getByBoard: async (boardId: string) => {
    const response = await fetch(`${API_URL}/api/boards/${boardId}/lists`, {
      headers: getAuthHeaders(),
    });
    return handleResponse(response);
  },

  create: async (boardId: string, data: { title: string; position?: number }) => {
    const response = await fetch(`${API_URL}/api/boards/${boardId}/lists`, {
      method: "POST",
      headers: getAuthHeaders(),
      body: JSON.stringify(data),
    });
    return handleResponse(response);
  },

  update: async (boardId: string, listId: string, data: { title?: string; position?: number }) => {
    const response = await fetch(`${API_URL}/api/boards/${boardId}/lists/${listId}`, {
      method: "PATCH",
      headers: getAuthHeaders(),
      body: JSON.stringify(data),
    });
    return handleResponse(response);
  },

  delete: async (boardId: string, listId: string) => {
    const response = await fetch(`${API_URL}/api/boards/${boardId}/lists/${listId}`, {
      method: "DELETE",
      headers: getAuthHeaders(),
    });
    return handleResponse(response);
  },

  reorder: async (boardId: string, lists: { _id: string; position: number }[]) => {
    const response = await fetch(`${API_URL}/api/boards/${boardId}/lists/reorder`, {
      method: "POST",
      headers: getAuthHeaders(),
      body: JSON.stringify({ lists }),
    });
    return handleResponse(response);
  },
};

// Card API
export type CardCreateData = {
  requester?: string;
  title: string;
  description?: string;
  customerPhone?: string;
  customerEmail?: string;
  bookingRef?: string;
  agencyName?: string;
  destination?: string;
  travelerCount?: number;
  travelServices?: ("Flight" | "Hotel" | "Tour" | "Transfer" | "Other")[];
  hotelName?: string;
  source?: string;
  salesStage?: "New" | "Contacted" | "Qualified" | "Quoted" | "Follow-up" | "Won" | "Lost";
  qualificationStatus?: "Unqualified" | "Qualified" | "Not a fit";
  leadNeed?: string;
  leadBudget?: number;
  travelDates?: string;
  lossReason?: string;
  followUpAt?: string | null;
  followUpChannel?: "WhatsApp" | "Email" | "Phone" | "Other";
  followUpNote?: string;
  followUpCompleted?: boolean;
  accountingStatus?: "Not ready" | "Ready for accounting" | "Sent to accounting" | "Paid" | "Closed";
  accountingReference?: string;
  accountingNotes?: string;
  type?: string;
  checkInDate?: string;
  checkOutDate?: string;
  arrivalDate?: string;
  status?: string;
};

export const cardApi = {
  create: async (boardId: string, listId: string, data: CardCreateData) => {
    const response = await fetch(`${API_URL}/api/boards/${boardId}/lists/${listId}/cards`, {
      method: "POST",
      headers: getAuthHeaders(),
      body: JSON.stringify(data),
    });
    return handleResponse(response);
  },

  getById: async (boardId: string, listId: string, cardId: string) => {
    const response = await fetch(`${API_URL}/api/boards/${boardId}/lists/${listId}/cards/${cardId}`, {
      headers: getAuthHeaders(),
    });
    return handleResponse(response);
  },

  update: async (
    boardId: string,
    listId: string,
    cardId: string,
    data: Partial<CardUpdateData>
  ) => {
    const response = await fetch(`${API_URL}/api/boards/${boardId}/lists/${listId}/cards/${cardId}`, {
      method: "PATCH",
      headers: getAuthHeaders(),
      body: JSON.stringify(data),
    });
    return handleResponse(response);
  },

  delete: async (boardId: string, listId: string, cardId: string) => {
    const response = await fetch(`${API_URL}/api/boards/${boardId}/lists/${listId}/cards/${cardId}`, {
      method: "DELETE",
      headers: getAuthHeaders(),
    });
    return handleResponse(response);
  },

  reorder: async (
    boardId: string,
    listId: string,
    data: { cardId: string; newPosition: number; newListId?: string }
  ) => {
    const response = await fetch(`${API_URL}/api/boards/${boardId}/lists/${listId}/cards/reorder`, {
      method: "POST",
      headers: getAuthHeaders(),
      body: JSON.stringify(data),
    });
    return handleResponse(response);
  },

  addComment: async (boardId: string, listId: string, cardId: string, text: string) => {
    const response = await fetch(`${API_URL}/api/boards/${boardId}/lists/${listId}/cards/${cardId}/comments`, {
      method: "POST",
      headers: getAuthHeaders(),
      body: JSON.stringify({ text }),
    });
    return handleResponse(response);
  },

  editComment: async (boardId: string, listId: string, cardId: string, commentId: string, text: string) => {
    const response = await fetch(
      `${API_URL}/api/boards/${boardId}/lists/${listId}/cards/${cardId}/comments/${commentId}`,
      {
        method: "PATCH",
        headers: getAuthHeaders(),
        body: JSON.stringify({ text }),
      }
    );
    return handleResponse(response);
  },

  deleteComment: async (boardId: string, listId: string, cardId: string, commentId: string) => {
    const response = await fetch(
      `${API_URL}/api/boards/${boardId}/lists/${listId}/cards/${cardId}/comments/${commentId}`,
      {
        method: "DELETE",
        headers: getAuthHeaders(),
      }
    );
    return handleResponse(response);
  },

  addAttachment: async (boardId: string, listId: string, cardId: string, file: File) => {
    const formData = new FormData();
    formData.append("file", file);
    const token = localStorage.getItem("token");
    const response = await fetch(
      `${API_URL}/api/boards/${boardId}/lists/${listId}/cards/${cardId}/attachments`,
      {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      }
    );
    return handleResponse(response);
  },

  deleteAttachment: async (boardId: string, listId: string, cardId: string, attachmentId: string) => {
    const response = await fetch(
      `${API_URL}/api/boards/${boardId}/lists/${listId}/cards/${cardId}/attachments/${attachmentId}`,
      {
        method: "DELETE",
        headers: getAuthHeaders(),
      }
    );
    return handleResponse(response);
  },
};

