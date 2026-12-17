import assert from "node:assert/strict";
import test from "node:test";

import { buildCustomerStatement, statementCurrencies } from "../lib/customerStatement.js";

const orders = [
  { _id: "o1", orderNumber: "ORD-1", createdAt: "2026-01-10T10:00:00Z", customerTotal: 1000, currency: "SAR", status: "paid" },
  { _id: "o2", orderNumber: "ORD-2", createdAt: "2026-02-05T10:00:00Z", customerTotal: 500, currency: "SAR", status: "draft" },
];

const payments = [
  { orderId: "o1", amount: 600, currency: "SAR", status: "posted", paidAt: "2026-01-12T09:00:00Z", paymentMethod: "bank_transfer", paymentReference: "TRX-1" },
  { orderId: "o1", amount: 400, currency: "SAR", status: "pending", createdAt: "2026-01-20T09:00:00Z" },
];

test("a sale is charged once and a verified payment brings the balance down", () => {
  const statement = buildCustomerStatement({ orders, payments, currency: "SAR" });
  assert.equal(statement.entries.length, 3);
  assert.equal(statement.totals.debit, 1500);
  assert.equal(statement.totals.credit, 600);
  assert.equal(statement.totals.closingBalance, 900);
  assert.equal(statement.entries.at(-1)?.balance, 900);
});

test("a transfer waiting for accounting is reported apart, not counted as paid", () => {
  const statement = buildCustomerStatement({ orders, payments, currency: "SAR" });
  assert.equal(statement.pending.count, 1);
  assert.equal(statement.pending.amount, 400);
  assert.equal(statement.totals.credit, 600);
});

test("currencies are kept apart so a balance means something", () => {
  const mixed = [...orders, { _id: "o3", orderNumber: "ORD-3", createdAt: "2026-03-01T10:00:00Z", customerTotal: 200, currency: "USD", status: "draft" }];
  const sar = buildCustomerStatement({ orders: mixed, payments, currency: "SAR" });
  const usd = buildCustomerStatement({ orders: mixed, payments, currency: "USD" });
  assert.equal(sar.totals.debit, 1500);
  assert.equal(usd.totals.debit, 200);
  assert.deepEqual(statementCurrencies(mixed, payments), ["SAR", "USD"]);
});

test("rows are oldest first and a sale comes before the payment made on it", () => {
  const statement = buildCustomerStatement({
    orders: [{ _id: "o1", orderNumber: "ORD-1", createdAt: "2026-01-10T10:00:00Z", customerTotal: 1000, currency: "SAR", status: "draft" }],
    payments: [{ orderId: "o1", amount: 1000, currency: "SAR", status: "posted", paidAt: "2026-01-10T10:00:00Z" }],
    currency: "SAR",
  });
  assert.deepEqual(statement.entries.map((entry) => entry.kind), ["sale", "payment"]);
});

test("a cancelled sale is not a charge", () => {
  const statement = buildCustomerStatement({
    orders: [{ _id: "o1", orderNumber: "ORD-1", createdAt: "2026-01-10T10:00:00Z", customerTotal: 1000, currency: "SAR", status: "cancelled" }],
    payments: [],
    currency: "SAR",
  });
  assert.equal(statement.entries.length, 0);
  assert.equal(statement.totals.closingBalance, 0);
});

test("a refund is charged back to the client", () => {
  const statement = buildCustomerStatement({
    orders: [{ _id: "o1", orderNumber: "ORD-1", createdAt: "2026-01-10T10:00:00Z", customerTotal: 1000, currency: "SAR", status: "paid" }],
    payments: [
      { orderId: "o1", amount: 1000, currency: "SAR", status: "posted", paidAt: "2026-01-11T10:00:00Z" },
      { orderId: "o1", amount: 200, currency: "SAR", status: "refunded", paidAt: "2026-01-11T10:00:00Z", refundedAt: "2026-01-15T10:00:00Z" },
    ],
    currency: "SAR",
  });
  assert.equal(statement.totals.credit, 1000);
  assert.equal(statement.totals.debit, 1200);
  assert.equal(statement.totals.closingBalance, 200);
});

test("older rows fold into the opening balance instead of being listed", () => {
  const statement = buildCustomerStatement({ orders, payments, currency: "SAR", from: "2026-02-01" });
  assert.equal(statement.openingBalance, 400);
  assert.equal(statement.entries.length, 1);
  assert.equal(statement.entries[0].kind, "sale");
  assert.equal(statement.totals.closingBalance, 900);
});
