import assert from "node:assert/strict";
import test from "node:test";

import { COVERING_STATUSES, isCoveringStatus, summarizeCovering } from "../lib/covering.js";

test("only the three covering stages are accepted", () => {
  assert.deepEqual([...COVERING_STATUSES], ["Requested", "Paid by VCC", "Invoiced to agency"]);
  assert.equal(isCoveringStatus("Paid by VCC"), true);
  assert.equal(isCoveringStatus("Paid"), false);
  assert.equal(isCoveringStatus(undefined), false);
});

test("the summary reads the money from the sale", () => {
  const summary = summarizeCovering({ coveringStatus: "Invoiced to agency", netPaidToHotel: 3000, customerTotal: 4800, currency: "SAR" }, 3100);
  assert.equal(summary.coveringStatus, "Invoiced to agency");
  assert.equal(summary.sellToAgency, 4800);
  assert.equal(summary.netPaidToHotel, 3000);
  assert.equal(summary.supplierInvoiced, 3100);
  assert.equal(summary.margin, 1800);
  assert.equal(summary.currency, "SAR");
});

test("a sale with no covering recorded reads as Requested with zero paid", () => {
  const summary = summarizeCovering({ customerTotal: 1000, currency: "SAR" });
  assert.equal(summary.coveringStatus, "Requested");
  assert.equal(summary.netPaidToHotel, 0);
  assert.equal(summary.margin, 1000);
});
