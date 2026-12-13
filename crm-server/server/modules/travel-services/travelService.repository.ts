import { Card } from "../../models/Card.js";
import { TravelService } from "./travelService.schema.js";

/** A travel request (card) only exists for the caller if it belongs to the board in the URL. */
export async function findRequestForBoard(cardId: string, boardId: string) {
  const card = await Card.findById(cardId).populate("list", "board");
  return card && String((card.list as { board?: unknown } | null)?.board) === boardId ? card : null;
}

export function listServicesForCard(cardId: string) {
  return TravelService.find({ card: cardId }).sort({ createdAt: 1 });
}

export function createServiceForCard(cardId: string, createdBy: string, data: Record<string, unknown>) {
  return TravelService.create({ ...data, card: cardId, createdBy });
}

export async function updateServiceForCard(cardId: string, serviceId: string, data: Record<string, unknown>) {
  const service = await TravelService.findOne({ _id: serviceId, card: cardId });
  if (!service) return null;
  Object.assign(service, data);
  await service.save();
  return service;
}

export function deleteServiceForCard(cardId: string, serviceId: string) {
  return TravelService.findOneAndDelete({ _id: serviceId, card: cardId });
}
