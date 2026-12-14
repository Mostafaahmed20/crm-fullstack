import assert from "node:assert/strict";
import test from "node:test";

import {
  AMENDMENT_REOPEN_STATUS,
  isSaleFinanciallyClosed,
  isTerminalOrderStatus,
  reopenOrderStatusForAmendment,
} from "../lib/accountingReadiness.js";

test("a completed sale is terminal for money", () => {
  assert.equal(isTerminalOrderStatus("completed"), true);
  assert.equal(isTerminalOrderStatus("cancelled"), true);
  assert.equal(isTerminalOrderStatus("confirmed"), false);
});

test("an approved amendment reopens the sale into a status that accepts payments", () => {
  const reopened = { status: reopenOrderStatusForAmendment(), accountingStatus: "not_ready" };
  assert.equal(reopened.status, AMENDMENT_REOPEN_STATUS);
  assert.equal(isTerminalOrderStatus(reopened.status), false);
  assert.equal(isSaleFinanciallyClosed(reopened), false);
});

test("a closed sale stays closed until the amendment is approved", () => {
  assert.equal(isSaleFinanciallyClosed({ status: "completed", accountingStatus: "closed" }), true);
  assert.equal(isSaleFinanciallyClosed({ status: "completed", accountingStatus: "not_ready" }), true);
});

test("money can still be recorded while accounting holds the sale", () => {
  assert.equal(isSaleFinanciallyClosed({ status: "confirmed", accountingStatus: "sent" }), false);
  assert.equal(isSaleFinanciallyClosed({ status: "confirmed", accountingStatus: "received" }), false);
});
