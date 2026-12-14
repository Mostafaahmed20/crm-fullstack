import assert from "node:assert/strict";
import test from "node:test";

import {
  cardPaymentStatusFromOrder,
  getChangedDerivedCardFields,
  getChangedLockedCardMoneyFields,
} from "../lib/cardDerivedFields.js";

const card = {
  accountingStatus: "Not ready",
  accountingReference: "",
  accountingNotes: "",
  paymentStatus: "Pending",
  coveringStatus: "Requested",
  sellToAgency: 0,
  netPaidToHotel: 0,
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

test("the card money fields freeze once the case has a sale", () => {
  assert.deepEqual(getChangedLockedCardMoneyFields({ paymentStatus: "Paid" }, card), ["paymentStatus"]);
  assert.deepEqual(getChangedLockedCardMoneyFields({ coveringStatus: "Paid by VCC" }, card), ["coveringStatus"]);
  assert.deepEqual(getChangedLockedCardMoneyFields({ sellToAgency: 4800 }, card), ["sellToAgency"]);
  assert.deepEqual(getChangedLockedCardMoneyFields({ netPaidToHotel: 4000 }, card), ["netPaidToHotel"]);
});

test("an unchanged number is not a change", () => {
  assert.deepEqual(getChangedLockedCardMoneyFields({ sellToAgency: "0", netPaidToHotel: 0 }, card), []);
});

test("the card's payment status mirrors the sale", () => {
  assert.equal(cardPaymentStatusFromOrder({ customerTotal: 6600, amountPaid: 6600 }), "Paid");
  assert.equal(cardPaymentStatusFromOrder({ customerTotal: 6600, amountPaid: 2000 }), "Partially paid");
  assert.equal(cardPaymentStatusFromOrder({ customerTotal: 6600, amountPaid: 0 }), "Pending");
  assert.equal(cardPaymentStatusFromOrder(null), "");
});
