import { Activity } from "../models/Activity.js";
import { Board } from "../models/Board.js";
import { Card } from "../models/Card.js";
import { Notification } from "../models/Notification.js";
import { User } from "../models/User.js";
import { getSocketInstance } from "../socket.js";
import { emitNotifications } from "./notify.js";

type RecordActivityParams = {
  boardId: string;
  actorId: string;
  type: string;
  message: string;
  listId?: string;
  cardId?: string;
  meta?: Record<string, unknown>;
  notifyMembers?: boolean;
};


/** Who is involved enough in a case to be told about it: the board's people and the case's own. */
async function notificationAudience(boardId: string, cardId: string | undefined, actorId: string): Promise<string[]> {
  const ids = new Set<string>();
  const board = await Board.findById(boardId).select("owner members").lean() as any;
  if (board?.owner) ids.add(String(board.owner));
  for (const member of board?.members || []) {
    if (member?.user) ids.add(String(member.user));
  }
  if (cardId) {
    const card = await Card.findById(cardId).select("creator agent members").lean() as any;
    if (card?.creator) ids.add(String(card.creator));
    if (card?.agent) ids.add(String(card.agent));
    for (const member of card?.members || []) ids.add(String(member));
  }
  ids.delete(String(actorId));
  return Array.from(ids);
}

export async function recordActivity({
  boardId,
  actorId,
  type,
  message,
  listId,
  cardId,
  meta,
  notifyMembers = true,
}: RecordActivityParams) {
  const activity = new Activity({
    board: boardId,
    list: listId,
    card: cardId,
    actor: actorId,
    type,
    message,
    meta,
  });

  await activity.save();
  await activity.populate("actor", "username email");

  if (notifyMembers) {
    try {
      const actor = activity.actor as any;
      const actorName = actor?.username || "Someone";
      const messageWithActor = `${actorName} ${message}`;
      // Only the people the work concerns hear about it. Every account in the CRM used to be
      // notified of every board change, so an accountant had dozens of unread notes about other
      // people's cases and the ones that mattered were lost in them.
      const audience = await notificationAudience(boardId, cardId, actorId);
      const recipients = audience.map((id) => ({ _id: id }));

      if (recipients.length > 0) {
        const notifications = recipients.map((user) => ({
          recipient: user._id,
          sender: actorId,
          type: "activity" as const,
          card: cardId,
          board: boardId,
          message: messageWithActor,
          read: false,
        }));
        await Notification.insertMany(notifications);
        emitNotifications(
          notifications.map((n) => ({
            recipient: n.recipient.toString(),
            message: n.message,
            type: n.type,
            card: n.card,
            board: n.board,
          }))
        );
      }
    } catch (notifyError) {
      console.error("Activity notification error:", notifyError);
    }
  }

  try {
    const io = getSocketInstance();
    io.to(`board:${boardId}`).emit("activity:created", { activity });
  } catch (socketError) {
    console.error("Socket broadcast error (activity):", socketError);
  }

  return activity;
}
