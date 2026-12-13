import { Activity } from "../models/Activity.js";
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
      const recipients = await User.find({ _id: { $ne: actorId } }).select("_id");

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
