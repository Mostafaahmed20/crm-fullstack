import assert from "node:assert/strict";
import test from "node:test";

import { canEditCard, canManageCardAccess, isCardOwner, cardAccessPayload } from "../lib/cardAccess.js";

const owner = "user-owner";
const granted = "user-granted";
const stranger = "user-stranger";
const admin = { id: "user-admin", role: "admin" };

const card = {
  creator: "user-creator",
  agent: owner,
  editors: [{ user: granted }],
};

test("the owner edits the case: the agent on it, or whoever created it", () => {
  assert.equal(isCardOwner(card, owner), true);
  assert.equal(isCardOwner(card, "user-creator"), true);
  assert.equal(canEditCard(card, { id: owner, role: "user" }), true);
  assert.equal(canEditCard(card, { id: "user-creator", role: "user" }), true);
});

test("someone the owner added edits the case", () => {
  assert.equal(canEditCard(card, { id: granted, role: "user" }), true);
});

test("anyone else reads only, until they are granted", () => {
  assert.equal(canEditCard(card, { id: stranger, role: "user" }), false);
  const afterGrant = { ...card, editors: [...card.editors, { user: stranger }] };
  assert.equal(canEditCard(afterGrant, { id: stranger, role: "user" }), true);
});

test("an admin edits any case and grants on any case", () => {
  assert.equal(canEditCard(card, admin), true);
  assert.equal(canManageCardAccess(card, admin), true);
});

test("only the owner and an admin hand out edit rights", () => {
  assert.equal(canManageCardAccess(card, { id: owner, role: "user" }), true);
  assert.equal(canManageCardAccess(card, { id: granted, role: "user" }), false);
  assert.equal(canManageCardAccess(card, { id: stranger, role: "user" }), false);
});

test("the screen gets the three flags it needs", () => {
  assert.deepEqual(cardAccessPayload(card, { id: owner, role: "user" }), { canEdit: true, canManageAccess: true, isOwner: true });
  assert.deepEqual(cardAccessPayload(card, { id: stranger, role: "user" }), { canEdit: false, canManageAccess: false, isOwner: false });
  assert.deepEqual(cardAccessPayload(card, admin), { canEdit: true, canManageAccess: true, isOwner: false });
});

test("a card with no agent falls back to its creator", () => {
  const noAgent = { creator: "user-creator", editors: [] };
  assert.equal(canEditCard(noAgent, { id: "user-creator", role: "user" }), true);
  assert.equal(canEditCard(noAgent, { id: stranger, role: "user" }), false);
});
