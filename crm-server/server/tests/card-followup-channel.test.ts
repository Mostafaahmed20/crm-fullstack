import assert from "node:assert/strict";
import test from "node:test";

import { Card } from "../models/Card.js";

const baseCard = {
  title: "Madinah 19-22 Dec",
  requester: "ahmed Beledy",
  list: "6b1f00000000000000000001",
  creator: "6b1f00000000000000000002",
};

test("an empty follow-up channel is rejected by the card model", () => {
  const card = new Card({ ...baseCard, followUpChannel: "" });
  const error = card.validateSync();
  assert.ok(error, "expected a validation error");
  assert.ok(error?.errors?.followUpChannel, "followUpChannel should be the failing path");
});

test("a card saved with the follow-up off validates, and so does the sale that follows it", async () => {
  // what the case form now sends: no empty channel, follow-up fields cleared
  const card = new Card({
    ...baseCard,
    followUpAt: null,
    followUpChannel: "WhatsApp",
    followUpNote: "",
    followUpCompleted: false,
  });
  assert.equal(card.validateSync(), undefined);

  // creating the sale links the card to the order and saves it again; that save used to throw
  card.orderId = "6b1f00000000000000000003" as never;
  await assert.doesNotReject(card.validate());
});
