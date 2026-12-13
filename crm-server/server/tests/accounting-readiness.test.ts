import assert from "node:assert/strict";
import test from "node:test";

import { deriveSalesStageFromOrder, getAccountingReadiness, isAccountingLocked, isSaleFinanciallyClosed } from "../lib/accountingReadiness.js";

const completeCase = {
  customer: { agencyName: "Example Travel", location: "Cairo", email: "ops@example.test" },
  items: [{ _id: "service-1", description: "CAI-JED return tickets", salePrice: 300, supplierCost: 200 }],
  currency: "USD",
  balance: 0,
  customerPayments: { paid: 300, pending: 0 },
  travelerCount: 1,
};

test("a fully paid sale with priced services is ready for accounting", () => {
  assert.deepEqual(getAccountingReadiness(completeCase), { ready: true, blockers: [] });
});

test("a verified deposit is enough to hand the sale to accounting", () => {
  const result = getAccountingReadiness({
    ...completeCase,
    balance: 200,
    customerPayments: { paid: 100, pending: 0 },
  });
  assert.deepEqual(result, { ready: true, blockers: [] });
});

test("a sale without any verified payment is not ready", () => {
  const result = getAccountingReadiness({
    ...completeCase,
    balance: 300,
    customerPayments: { paid: 0, pending: 0 },
  });
  assert.equal(result.ready, false);
  assert.ok(result.blockers.includes("Record the customer deposit or payment"));
});

test("an unverified payment blocks the handoff", () => {
  const result = getAccountingReadiness({
    ...completeCase,
    balance: 300,
    customerPayments: { paid: 0, pending: 300 },
  });
  assert.equal(result.ready, false);
  assert.ok(result.blockers.includes("Verify the recorded payment before sending to accounting"));
});

test("the handoff needs a customer name, a traveler, a currency and a priced service", () => {
  const result = getAccountingReadiness({
    ...completeCase,
    customer: null,
    items: [],
    currency: "",
    travelerCount: 0,
  });
  assert.equal(result.ready, false);
  assert.ok(result.blockers.includes("Add the customer name"));
  assert.ok(result.blockers.includes("Add at least one traveler to the sale"));
  assert.ok(result.blockers.includes("Set the order currency"));
  assert.ok(result.blockers.includes("Add at least one priced service"));
});

test("a service without selling price or supplier cost blocks the handoff", () => {
  const result = getAccountingReadiness({
    ...completeCase,
    items: [{ _id: "service-1", description: "Hotel Makkah", salePrice: Number.NaN, supplierCost: 0 }],
  });
  assert.equal(result.ready, false);
  assert.ok(result.blockers.includes("Enter selling and supplier cost for Hotel Makkah"));
});

test("accounting handoff locks sent, received, and closed orders", () => {
  assert.equal(isAccountingLocked("not_ready"), false);
  assert.equal(isAccountingLocked("sent"), true);
  assert.equal(isAccountingLocked("received"), true);
  assert.equal(isAccountingLocked("closed"), true);
});

test("payments stay open through the accounting handoff and close only with the sale", () => {
  assert.equal(isSaleFinanciallyClosed({ status: "confirmed", accountingStatus: "sent" }), false);
  assert.equal(isSaleFinanciallyClosed({ status: "confirmed", accountingStatus: "received" }), false);
  assert.equal(isSaleFinanciallyClosed({ status: "completed", accountingStatus: "closed" }), true);
  assert.equal(isSaleFinanciallyClosed({ status: "cancelled", accountingStatus: "sent" }), true);
  assert.equal(isSaleFinanciallyClosed(null), false);
});

test("the case stage follows the sale once it is handed over or closed", () => {
  assert.equal(deriveSalesStageFromOrder({ status: "draft", accountingStatus: "not_ready" }), undefined);
  assert.equal(deriveSalesStageFromOrder({ status: "confirmed", accountingStatus: "sent" }), "Won");
  assert.equal(deriveSalesStageFromOrder({ status: "completed", accountingStatus: "closed" }), "Won");
  assert.equal(deriveSalesStageFromOrder({ status: "cancelled", accountingStatus: "sent" }), "Lost");
  assert.equal(deriveSalesStageFromOrder(null), undefined);
});
