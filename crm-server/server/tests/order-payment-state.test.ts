import assert from "node:assert/strict";
import test from "node:test";

import { getOrderPaymentState } from "../lib/orderPaymentState.js";

const order = { customerTotal: 2400, currency: "SAR" };

test("a sale with no payments is unpaid", () => {
  const state = getOrderPaymentState(order, []);
  assert.equal(state.paymentStatus, "unpaid");
  assert.equal(state.verifiedPaid, 0);
  assert.equal(state.balanceDue, 2400);
});

test("a verified payment for the whole total reads paid, whatever the order status says", () => {
  const state = getOrderPaymentState(order, [{ amount: 2400, status: "posted" }]);
  assert.equal(state.paymentStatus, "paid");
  assert.equal(state.verifiedPaid, 2400);
  assert.equal(state.balanceDue, 0);
});

test("a pending transfer alone reads partially paid", () => {
  const state = getOrderPaymentState(order, [{ amount: 2400, status: "pending" }]);
  assert.equal(state.paymentStatus, "partially_paid");
  assert.equal(state.verifiedPaid, 0);
  assert.equal(state.pendingPaid, 2400);
  assert.equal(state.balanceDue, 0);
});

test("a deposit reads partially paid and leaves the rest due", () => {
  const state = getOrderPaymentState(order, [{ amount: 1000, status: "posted" }]);
  assert.equal(state.paymentStatus, "partially_paid");
  assert.equal(state.verifiedPaid, 1000);
  assert.equal(state.balanceDue, 1400);
});

test("a refund takes money back out of the verified total", () => {
  const state = getOrderPaymentState(order, [
    { amount: 2400, status: "posted" },
    { amount: 400, status: "refunded" },
  ]);
  assert.equal(state.paymentStatus, "partially_paid");
  assert.equal(state.verifiedPaid, 2000);
  assert.equal(state.balanceDue, 400);
});

test("paying more than the total is still paid with nothing due", () => {
  const state = getOrderPaymentState(order, [{ amount: 2500, status: "posted" }]);
  assert.equal(state.paymentStatus, "paid");
  assert.equal(state.balanceDue, 0);
});

test("an unpriced sale is unpaid rather than paid", () => {
  const state = getOrderPaymentState({ customerTotal: 0, currency: "SAR" }, []);
  assert.equal(state.paymentStatus, "unpaid");
  assert.equal(state.balanceDue, 0);
});
