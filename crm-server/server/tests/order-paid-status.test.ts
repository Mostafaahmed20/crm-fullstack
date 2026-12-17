import assert from "node:assert/strict";
import test from "node:test";

import { deriveOrderStatusAfterPayment, paymentWouldExceedTotal } from "../models/Order.js";

test("collecting the whole total puts the sale in paid", () => {
  assert.equal(deriveOrderStatusAfterPayment("partially_paid", 1000, 1000), "paid");
  assert.equal(deriveOrderStatusAfterPayment("draft", 1000, 1000), "paid");
  assert.equal(deriveOrderStatusAfterPayment("quoted", 1000.004, 1000), "paid");
});

test("part of the total is partially paid", () => {
  assert.equal(deriveOrderStatusAfterPayment("draft", 400, 1000), "partially_paid");
  assert.equal(deriveOrderStatusAfterPayment("partially_paid", 999, 1000), "partially_paid");
});

test("no money leaves the workflow status alone", () => {
  assert.equal(deriveOrderStatusAfterPayment("draft", 0, 1000), "draft");
  assert.equal(deriveOrderStatusAfterPayment("reserved", 0, 1000), "reserved");
});

test("a total of zero never marks a sale paid by itself", () => {
  assert.equal(deriveOrderStatusAfterPayment("draft", 500, 0), "partially_paid");
});

test("a payment that passes the total is refused", () => {
  assert.equal(paymentWouldExceedTotal(0, 1100, 1000), true);
  assert.equal(paymentWouldExceedTotal(700, 400, 1000), true);
  assert.equal(paymentWouldExceedTotal(700, 300, 1000), false);
  assert.equal(paymentWouldExceedTotal(1000, 0.01, 1000), true);
});

test("a sale with no total set does not block payments", () => {
  assert.equal(paymentWouldExceedTotal(0, 500, 0), false);
});
