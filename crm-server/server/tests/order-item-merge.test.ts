import assert from "node:assert/strict";
import test from "node:test";

import { mergeQuotationAndServices } from "../lib/orderItemMerge.js";

test("a travel service already priced in the quote is not billed twice", () => {
  const { items, warnings } = mergeQuotationAndServices(
    [{ serviceType: "Flight", description: "CAI-JED return", quantity: 2, netRate: 5000, sellingRate: 3400 }],
    [{ type: "Flight", title: "Flight x2", netCost: 5000, sellingPrice: 6800 }]
  );
  assert.equal(items.length, 1);
  assert.equal(items.reduce((sum, item) => sum + item.salePrice * item.quantity, 0), 6800);
  assert.deepEqual(warnings, []);
});

test("a service priced differently from the quote is kept and flagged for review", () => {
  const { items, warnings } = mergeQuotationAndServices(
    [{ serviceType: "Flight", description: "CAI-JED return", quantity: 1, netRate: 5000, sellingRate: 6800 }],
    [{ type: "Flight", title: "CAI-JED one way", netCost: 2000, sellingPrice: 2900 }]
  );
  assert.equal(items.length, 2);
  assert.equal(items[1].metadata.source, "travel_service");
  assert.equal(items[1].metadata.possibleDuplicateOf, "CAI-JED return");
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /amount differs/);
});

test("a service with no quote line of its type is added silently", () => {
  const { items, warnings } = mergeQuotationAndServices(
    [{ serviceType: "Flight", description: "CAI-JED", quantity: 1, netRate: 100, sellingRate: 150 }],
    [{ type: "Hotel", title: "Hilton Jeddah 3 nights", netCost: 300, sellingPrice: 420 }]
  );
  assert.deepEqual(items.map((item) => item.productType), ["flight", "hotel"]);
  assert.equal(items[1].salePrice, 420);
  assert.equal(items[1].supplierCost, 300);
  assert.deepEqual(warnings, []);
});

test("a quote with no services keeps its own lines", () => {
  const { items, warnings } = mergeQuotationAndServices(
    [{ serviceType: "Other", description: "Visa", quantity: 1, netRate: 20, sellingRate: 40 }],
    []
  );
  assert.equal(items.length, 1);
  assert.equal(items[0].description, "Visa");
  assert.equal(items[0].productType, "other");
  assert.deepEqual(warnings, []);
});

test("two services of the same type at different prices are both kept", () => {
  const { items, warnings } = mergeQuotationAndServices(
    [],
    [
      { type: "Flight", title: "CAI-JED", netCost: 1000, sellingPrice: 1400 },
      { type: "Flight", title: "JED-CAI", netCost: 900, sellingPrice: 1300 },
    ]
  );
  assert.equal(items.length, 2);
  assert.deepEqual(warnings, []);
});
