import { Response, Router } from "express";

import { authMiddleware, requireAnyWorkflowRoleOrBoardAdmin, requireVerifiedEmail } from "../../middleware/auth.js";
import { boardAuth, BoardAuthRequest } from "../../middleware/boardAuth.js";
import { canEditCard } from "../../lib/cardAccess.js";
import { pickServiceInput, validateNewService, validateServiceInput } from "./serviceInput.js";
import {
  createServiceForCard,
  deleteServiceForCard,
  findRequestForBoard,
  listServicesForCard,
  updateServiceForCard,
} from "./travelService.repository.js";

/**
 * Travel services: the priced components of a request (flight, hotel, transfer...).
 * HTTP only — rules live in serviceInput.ts and pricing.ts, persistence in the repository.
 */
const router = Router({ mergeParams: true });
// A priced service belongs to one case, so the case decides who may change it.
router.use(authMiddleware, requireVerifiedEmail, boardAuth());

const NOT_FOUND = "Travel request not found";

router.get("/:cardId/services", async (req: BoardAuthRequest, res: Response) => {
  const card = await findRequestForBoard(req.params.cardId, req.params.boardId);
  if (!card) return res.status(404).json({ message: NOT_FOUND });
  res.json(await listServicesForCard(String(card._id)));
});

router.post("/:cardId/services", requireAnyWorkflowRoleOrBoardAdmin(["sales", "operations"]), async (req: BoardAuthRequest, res: Response) => {
  const card = await findRequestForBoard(req.params.cardId, req.params.boardId);
  if (!card) return res.status(404).json({ message: NOT_FOUND });
  if (!canEditCard(card, req.user || { id: String(req.userId || "") })) {
    return res.status(403).json({ message: "This case is read-only for you. Only its owner and the people they add can change it.", code: "CARD_READ_ONLY" });
  }

  const data = pickServiceInput(req.body || {});
  const error = validateNewService(data);
  if (error) return res.status(400).json({ message: error });
  res.status(201).json(await createServiceForCard(String(card._id), String(req.userId), data));
});

router.patch("/:cardId/services/:serviceId", requireAnyWorkflowRoleOrBoardAdmin(["sales", "operations"]), async (req: BoardAuthRequest, res: Response) => {
  const card = await findRequestForBoard(req.params.cardId, req.params.boardId);
  if (!card) return res.status(404).json({ message: NOT_FOUND });
  if (!canEditCard(card, req.user || { id: String(req.userId || "") })) {
    return res.status(403).json({ message: "This case is read-only for you. Only its owner and the people they add can change it.", code: "CARD_READ_ONLY" });
  }

  const data = pickServiceInput(req.body || {});
  const error = validateServiceInput(data);
  if (error) return res.status(400).json({ message: error });
  const service = await updateServiceForCard(String(card._id), req.params.serviceId, data);
  if (!service) return res.status(404).json({ message: "Travel service not found" });
  res.json(service);
});

router.delete("/:cardId/services/:serviceId", requireAnyWorkflowRoleOrBoardAdmin(["sales", "operations"]), async (req: BoardAuthRequest, res: Response) => {
  const card = await findRequestForBoard(req.params.cardId, req.params.boardId);
  if (!card) return res.status(404).json({ message: NOT_FOUND });
  if (!canEditCard(card, req.user || { id: String(req.userId || "") })) {
    return res.status(403).json({ message: "This case is read-only for you. Only its owner and the people they add can change it.", code: "CARD_READ_ONLY" });
  }

  const service = await deleteServiceForCard(String(card._id), req.params.serviceId);
  if (!service) return res.status(404).json({ message: "Travel service not found" });
  res.status(204).send();
});

export default router;
