import assert from "node:assert/strict";
import test from "node:test";

import { getBoardRole, hasBoardRoleAtLeast, resolveBoardRole } from "../lib/accessControl.js";

const ownerId = "user-owner";
const memberId = "user-member";
const guestId = "user-guest";
const strangerId = "user-stranger";
const adminId = "user-admin";

const admin = { id: adminId, role: "admin" };
const plain = (id: string) => ({ id, role: "user" });

// The owner is not in the member list: the board was handed over, or the list was trimmed.
const board = {
  owner: ownerId,
  members: [
    { user: memberId, role: "member" },
    { user: guestId, role: "guest" },
  ],
};

const boardWithOwner = {
  owner: ownerId,
  members: [
    { user: ownerId, role: "admin" },
    { user: memberId, role: "member" },
  ],
};

const legacyBoard = { owner: ownerId, members: [ownerId, memberId] };

test("a global admin acts as admin on every board, member or not", () => {
  assert.equal(resolveBoardRole(board, admin), "admin");
  assert.equal(resolveBoardRole(boardWithOwner, admin), "admin");
  assert.equal(resolveBoardRole(legacyBoard, admin), "admin");
  assert.equal(hasBoardRoleAtLeast(resolveBoardRole(board, admin), "admin"), true);
});

test("the board's owner acts as admin on it even when the member list leaves them out", () => {
  assert.equal(resolveBoardRole(board, plain(ownerId)), "admin");
  assert.equal(getBoardRole(board, ownerId), "admin");
  assert.equal(resolveBoardRole(legacyBoard, plain(ownerId)), "admin");
});

test("everyone else keeps exactly the role they were given", () => {
  assert.equal(resolveBoardRole(board, plain(memberId)), "member");
  assert.equal(resolveBoardRole(board, plain(guestId)), "guest");
  assert.equal(resolveBoardRole(boardWithOwner, plain(memberId)), "member");
  assert.equal(resolveBoardRole(legacyBoard, plain(memberId)), "member");
});

test("someone the board never listed is an observer, and observer is below guest and member", () => {
  assert.equal(resolveBoardRole(board, plain(strangerId)), "observer");
  assert.equal(getBoardRole(board, strangerId), null);
  assert.equal(hasBoardRoleAtLeast("observer", "guest"), false);
  assert.equal(hasBoardRoleAtLeast("observer", "member"), false);
});

test("a guest still cannot pass a member gate", () => {
  assert.equal(hasBoardRoleAtLeast(resolveBoardRole(board, plain(guestId)), "member"), false);
  assert.equal(hasBoardRoleAtLeast(resolveBoardRole(board, plain(guestId)), "guest"), true);
});

test("a missing user resolves to observer, never admin", () => {
  assert.equal(resolveBoardRole(board, undefined), "observer");
  assert.equal(resolveBoardRole(board, { role: "user" }), "observer");
});
