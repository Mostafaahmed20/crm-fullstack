import assert from "node:assert/strict";
import test from "node:test";

import { buildOrderAccessFilter } from "../lib/orderAccess.js";

test("a global admin reaches every sale, with no filter at all", () => {
  const filter = buildOrderAccessFilter({ id: "admin-1", role: "admin" }, [], [], []);
  assert.deepEqual(filter, {});
});

test("an employee still sees only their own sales and their boards", () => {
  const filter: any = buildOrderAccessFilter({ id: "user-1", role: "user", workflowRoles: ["sales"] }, ["board-1"], ["card-1"], []);
  const clauses = filter.$or as Record<string, unknown>[];
  assert.equal(clauses.length, 3);
  assert.deepEqual(clauses[0], { ownerId: "user-1" });
  assert.deepEqual(clauses[1], { sourceBoardId: { $in: ["board-1"] } });
  assert.deepEqual(clauses[2], { sourceCardId: { $in: ["card-1"] } });
});

test("an accountant also reaches what was handed over or holds a pending transfer", () => {
  const filter: any = buildOrderAccessFilter({ id: "acc-1", role: "user", workflowRoles: ["accounting"] }, [], [], ["order-9"]);
  const clauses = filter.$or as Record<string, unknown>[];
  assert.ok(clauses.some((clause) => JSON.stringify(clause).includes("order-9")));
  assert.ok(clauses.some((clause) => JSON.stringify(clause).includes("accountingStatus")));
});
