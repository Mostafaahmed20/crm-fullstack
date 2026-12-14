import assert from "node:assert/strict";
import test from "node:test";

import { getOrderPaymentState } from "../lib/orderPaymentState.js";

const order = { customerTotal: 2200, currency: "SAR" };

test("a sale with no payments is unpaid", () => {
  const state = getOrderPaymentState(order, []);
  assert.equal(state.paymentStatus, "unpaid");
  assert.equal(state.verifiedPaid, 0);
  assert.equal(state.verifiedOutstanding, 2200);
  assert.equal(state.outstandingAfterPending, 2200);
});

test("a transfer for the whole total that nobody verified is pending verification", () => {
  const state = getOrderPaymentState(order, [{ amount: 2200, status: "pending" }]);
  assert.equal(state.paymentStatus, "pending_verification");
  assert.equal(state.verifiedPaid, 0);
  // The money is not collected: the verified figure still shows the whole sale as outstanding.
  assert.equal(state.verifiedOutstanding, 2200);
  assert.equal(state.outstandingAfterPending, 0);
  assert.equal(state.pendingPaid, 2200);
});

test("a verified payment for the whole total reads paid, whatever the order status says", () => {
  const state = getOrderPaymentState(order, [{ amount: 2200, status: "posted" }]);
  assert.equal(state.paymentStatus, "paid");
  assert.equal(state.verifiedPaid, 2200);
  assert.equal(state.verifiedOutstanding, 0);
});

test("a deposit reads partially paid and leaves the rest outstanding", () => {
  const state = getOrderPaymentState(order, [{ amount: 1000, status: "posted" }]);
  assert.equal(state.paymentStatus, "partially_paid");
  assert.equal(state.verifiedPaid, 1000);
  assert.equal(state.verifiedOutstanding, 1200);
  assert.equal(state.outstandingAfterPending, 1200);
});

test("a verified deposit plus a pending transfer reports both figures apart", () => {
  const state = getOrderPaymentState(order, [
    { amount: 1000, status: "posted" },
    { amount: 1200, status: "pending" },
  ]);
  assert.equal(state.paymentStatus, "partially_paid");
  assert.equal(state.verifiedOutstanding, 1200);
  assert.equal(state.outstandingAfterPending, 0);
});

test("a refund pulls the verified total back and reopens the outstanding", () => {
  const state = getOrderPaymentState(order, [
    { amount: 2200, status: "posted" },
    { amount: 2200, status: "refunded" },
  ]);
  assert.equal(state.paymentStatus, "unpaid");
  assert.equal(state.verifiedPaid, 0);
  assert.equal(state.verifiedOutstanding, 2200);
});

test("a rejected transfer leaves nothing behind", () => {
  const state = getOrderPaymentState(order, [{ amount: 2200, status: "failed" }]);
  assert.equal(state.paymentStatus, "unpaid");
  assert.equal(state.pendingPaid, 0);
  assert.equal(state.verifiedOutstanding, 2200);
});

test("paying more than the total is still paid with nothing outstanding", () => {
  const state = getOrderPaymentState(order, [{ amount: 2300, status: "posted" }]);
  assert.equal(state.paymentStatus, "paid");
  assert.equal(state.verifiedOutstanding, 0);
});

test("an unpriced sale is unpaid rather than paid", () => {
  const state = getOrderPaymentState({ customerTotal: 0, currency: "SAR" }, []);
  assert.equal(state.paymentStatus, "unpaid");
  assert.equal(state.verifiedOutstanding, 0);
});
