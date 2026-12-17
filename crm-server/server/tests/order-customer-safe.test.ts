import assert from "node:assert/strict";
import test from "node:test";

import { DELETED_CUSTOMER_LABEL, safeOrderCustomer, withSafeCustomer } from "../lib/orderCustomer.js";

test("a populated client comes through as its name", () => {
  const safe = safeOrderCustomer({ _id: "c1", customerName: "Salem", agencyName: "Agency", email: "a@b.c" });
  assert.equal(safe.customerName, "Salem");
  assert.equal(safe._id, "c1");
});

test("a deleted client profile never comes back as null", () => {
  const safe = safeOrderCustomer(null, "Salem");
  assert.equal(safe.customerName, "Salem");
  assert.equal(safe._id, null);
});

test("a sale with no remembered name still reads as a client", () => {
  const safe = safeOrderCustomer(null, "");
  assert.equal(safe.customerName, DELETED_CUSTOMER_LABEL);
});

test("an order document is safe to read whole", () => {
  const order = withSafeCustomer({ _id: "o1", customerId: null, customerNameSnapshot: "Noura" });
  assert.equal((order.customerId as any).customerName, "Noura");
});
