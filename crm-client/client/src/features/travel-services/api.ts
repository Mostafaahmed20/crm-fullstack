import { requestJson } from "@/shared/api/http";

export type TravelServiceType =
  | "Flight"
  | "Hotel"
  | "Transfer"
  | "Tour"
  | "Activity"
  | "Transportation"
  | "Visa"
  | "Insurance"
  | "Guide"
  | "Cruise"
  | "Other";

export type TravelService = {
  _id: string;
  type: TravelServiceType;
  title: string;
  supplierName?: string;
  pricingSource?: string;
  supplierReference?: string;
  currency: string;
  netCost: number;
  sellingPrice: number;
  profit: number;
  marginPercent: number;
  status: "Requested" | "Quoted" | "Optioned" | "Confirmed" | "Cancelled";
  details: Record<string, unknown>;
  notes?: string;
};

export type TravelServiceInput = Omit<TravelService, "_id" | "profit" | "marginPercent">;

const base = (boardId: string, cardId: string) => `/api/boards/${boardId}/requests/${cardId}/services`;

export const travelServiceApi = {
  list: (boardId: string, cardId: string) =>
    requestJson<TravelService[]>(base(boardId, cardId), {}, "Could not load travel services"),

  create: (boardId: string, cardId: string, data: TravelServiceInput) =>
    requestJson<TravelService>(base(boardId, cardId), { method: "POST", body: JSON.stringify(data) }, "Could not add the service"),

  update: (boardId: string, cardId: string, serviceId: string, data: Partial<TravelServiceInput>) =>
    requestJson<TravelService>(`${base(boardId, cardId)}/${serviceId}`, { method: "PATCH", body: JSON.stringify(data) }, "Could not update the service"),

  remove: (boardId: string, cardId: string, serviceId: string) =>
    requestJson<void>(`${base(boardId, cardId)}/${serviceId}`, { method: "DELETE" }, "Could not remove the service"),
};
