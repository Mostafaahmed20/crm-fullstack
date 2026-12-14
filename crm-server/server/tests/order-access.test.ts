import assert from "node:assert/strict";
import test from "node:test";

import { buildOrderAccessFilter, isAccountingActor, orderActor } from "../lib/orderAccess.js";

test("a board member reaches the sales of their own board", () => {
  const filter = buildOrderAccessFilter({ id: "u1", role: "user", workflowRoles: ["sales"] }, ["b1"], ["c1"]);
  assert.deepEqual(filter, {
    $or: [
      { ownerId: "u1" },
      { sourceBoardId: { $in: ["b1"] } },
      { sourceCardId: { $in: ["c1"] } },
    ],
  });
});

test("accounting reaches every handed-over sale without a board membership", () => {
  const filter = buildOrderAccessFilter({ id: "acc", role: "user", workflowRoles: ["accounting"] }, [], []) as any;
  assert.equal(filter.$or.length, 4);
  assert.deepEqual(filter.$or[3], { accountingStatus: { $in: ["sent", "received", "closed"] } });
});

test("accounting also reaches a sale holding a transfer that waits for verification", () => {
  const filter = buildOrderAccessFilter({ id: "acc", role: "user", workflowRoles: ["accounting"] }, [], [], ["o1", "o2"]) as any;
  assert.equal(filter.$or.length, 5);
  assert.deepEqual(filter.$or[4], { _id: { $in: ["o1", "o2"] } });
});

test("a sale with a pending transfer adds no clause for anyone else", () => {
  const filter = buildOrderAccessFilter({ id: "s", role: "user", workflowRoles: ["sales"] }, [], [], ["o1"]) as any;
  assert.equal(filter.$or.length, 3);
});

test("sales does not get the accounting clause", () => {
  const filter = buildOrderAccessFilter({ id: "s", role: "user", workflowRoles: ["sales"] }, [], []) as any;
  assert.equal(filter.$or.length, 3);
});

test("a global admin counts as accounting", () => {
  assert.equal(isAccountingActor({ id: "a", role: "admin", workflowRoles: [] }), true);
});

test("an account with no departments does not get accounting", () => {
  assert.equal(isAccountingActor({ id: "legacy", role: "user", workflowRoles: undefined }), false);
  assert.equal(isAccountingActor({ id: "legacy", role: "user", workflowRoles: [] }), false);
  assert.equal(isAccountingActor({ id: "acc", role: "user", workflowRoles: ["accounting"] }), true);
});

test("orderActor reads the authenticated user, not only the id", () => {
  assert.deepEqual(
    orderActor({ userId: "u1", user: { id: "u1", role: "user", workflowRoles: ["accounting"] } }),
    { id: "u1", role: "user", workflowRoles: ["accounting"] }
  );
  assert.deepEqual(orderActor({ userId: "u2" }), { id: "u2", role: undefined, workflowRoles: undefined });
});
