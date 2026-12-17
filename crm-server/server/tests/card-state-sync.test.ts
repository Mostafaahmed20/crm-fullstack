import assert from "node:assert/strict";
import test from "node:test";

import { statusFromSalesStage, salesStageFromStatus, syncCardState } from "../lib/cardState.js";

test("a cancelled case lands in the Lost stage the list reads", () => {
  assert.equal(salesStageFromStatus("Cancelled"), "Lost");
  assert.deepEqual(syncCardState({ status: "Cancelled" }), { status: "Cancelled", salesStage: "Lost" });
});

test("a finished case lands in Won", () => {
  assert.equal(salesStageFromStatus("Completed"), "Won");
  assert.equal(salesStageFromStatus("Closed"), "Won");
});

test("stage written on its own fills the status", () => {
  assert.equal(statusFromSalesStage("Lost"), "Cancelled");
  assert.deepEqual(syncCardState({ salesStage: "Won" }), { salesStage: "Won", status: "Completed" });
});

test("a value the caller sent is never overwritten", () => {
  assert.deepEqual(syncCardState({ status: "In Progress", salesStage: "Quoted" }), { status: "In Progress" });
});

test("nothing to sync returns nothing", () => {
  assert.deepEqual(syncCardState({}), {});
  assert.deepEqual(syncCardState({ status: "" }), {});
});

test("every status the card form offers maps to a stage", () => {
  for (const status of ["New", "In Progress", "Pending Supplier", "Pending Client", "Completed", "Closed", "Cancelled"]) {
    assert.ok(salesStageFromStatus(status), `no stage for ${status}`);
  }
});
