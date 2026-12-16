import assert from "node:assert/strict";
import test from "node:test";

import {
  cardPaymentStatusFromOrder,
  getAttemptedRemovedCardMoneyFields,
  getChangedDerivedCardFields,
} from "../lib/cardDerivedFields.js";

const card = {
  accountingStatus: "Not ready",
  accountingReference: "",
  accountingNotes: "",
};

test("repeating the accounting status the card already carries is allowed", () => {
  assert.deepEqual(getChangedDerivedCardFields({ accountingStatus: "Not ready", title: "Case" }, card), []);
});

test("the card cannot move the accounting status", () => {
  assert.deepEqual(getChangedDerivedCardFields({ accountingStatus: "Closed" }, card), ["accountingStatus"]);
  assert.deepEqual(getChangedDerivedCardFields({ accountingStatus: "Sent to accounting" }, card), ["accountingStatus"]);
});

test("the card cannot write the accounting reference or notes", () => {
  assert.deepEqual(getChangedDerivedCardFields({ accountingReference: "INV-1" }, card), ["accountingReference"]);
  assert.deepEqual(getChangedDerivedCardFields({ accountingNotes: "paid by transfer" }, card), ["accountingNotes"]);
});

test("the card refuses every money field, whether or not the case has a sale", () => {
  assert.deepEqual(getAttemptedRemovedCardMoneyFields({ paymentStatus: "Paid" }), ["paymentStatus"]);
  assert.deepEqual(getAttemptedRemovedCardMoneyFields({ coveringStatus: "Paid by VCC" }), ["coveringStatus"]);
  assert.deepEqual(getAttemptedRemovedCardMoneyFields({ sellToAgency: 4800 }), ["sellToAgency"]);
  assert.deepEqual(getAttemptedRemovedCardMoneyFields({ netPaidToHotel: 4000 }), ["netPaidToHotel"]);
  assert.deepEqual(getAttemptedRemovedCardMoneyFields({ serviceOrders: [] }), ["serviceOrders"]);
});

test("a card update that touches no money is untouched by the refusal", () => {
  assert.deepEqual(getAttemptedRemovedCardMoneyFields({ title: "Case", status: "Confirmed" }), []);
  assert.deepEqual(getAttemptedRemovedCardMoneyFields({ netPaidToHotel: undefined }), []);
});

test("the card's payment status mirrors the sale", () => {
  assert.equal(cardPaymentStatusFromOrder({ customerTotal: 6600, amountPaid: 6600 }), "Paid");
  assert.equal(cardPaymentStatusFromOrder({ customerTotal: 6600, amountPaid: 2000 }), "Partially paid");
  assert.equal(cardPaymentStatusFromOrder({ customerTotal: 6600, amountPaid: 0 }), "Pending");
  assert.equal(cardPaymentStatusFromOrder(null), "");
});
