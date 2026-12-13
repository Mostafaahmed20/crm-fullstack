import assert from "node:assert/strict";
import test from "node:test";

import { calculateServiceFinancials, calculateServiceTotals } from "../modules/travel-services/pricing.js";
import { pickServiceInput, validateNewService, validateServiceInput } from "../modules/travel-services/serviceInput.js";

test("profit and margin come from net and selling price", () => {
  assert.deepEqual(calculateServiceFinancials({ netCost: 1000, sellingPrice: 2000 }), { profit: 1000, marginPercent: 50 });
  assert.deepEqual(calculateServiceFinancials({ netCost: 1200, sellingPrice: 1000 }), { profit: -200, marginPercent: -20 });
});

test("a service priced at zero has no margin instead of a division error", () => {
  assert.deepEqual(calculateServiceFinancials({ netCost: 500, sellingPrice: 0 }), { profit: -500, marginPercent: 0 });
  assert.deepEqual(calculateServiceFinancials({}), { profit: 0, marginPercent: 0 });
});

test("totals add every service and keep the rounded margin", () => {
  const totals = calculateServiceTotals([
    { netCost: 1000, sellingPrice: 2000 },
    { netCost: 500, sellingPrice: 1000 },
  ]);
  assert.equal(totals.netCost, 1500);
  assert.equal(totals.sellingPrice, 3000);
  assert.equal(totals.profit, 1500);
  assert.equal(totals.marginPercent, 50);
});

test("only known fields are accepted from a client", () => {
  const picked = pickServiceInput({ title: "Hotel", netCost: 10, sellingPrice: 20, profit: 999, card: "other", createdBy: "someone" });
  assert.deepEqual(Object.keys(picked).sort(), ["netCost", "sellingPrice", "title"]);
});

test("validation rejects bad types, currencies and negative money", () => {
  assert.equal(validateServiceInput({ type: "Yacht" }), "Invalid travel service type");
  assert.equal(validateServiceInput({ currency: "RIYAL" }), "Currency must be a three-letter code");
  assert.equal(validateServiceInput({ netCost: -1 }), "netCost must be a non-negative number");
  assert.equal(validateServiceInput({ type: "Hotel", currency: "SAR", netCost: 0, sellingPrice: 0 }), null);
});

test("a new service needs a type and a title", () => {
  assert.equal(validateNewService({ type: "Hotel" }), "Service type and title are required");
  assert.equal(validateNewService({ title: "Hilton" }), "Service type and title are required");
  assert.equal(validateNewService({ type: "Hotel", title: "Hilton" }), null);
});
