import assert from "node:assert/strict";
import test from "node:test";

import {
  currencyFromServices,
  linesFromServices,
  priceIncomingLines,
  quoteTypeForService,
  syncDraftLines,
  type DraftLine,
} from "../lib/quotationDraft.js";

const hotel = { _id: "s1", type: "Hotel", title: "Madinah hotel", supplierName: "BEDLINK", netCost: 4800, sellingPrice: 6600, currency: "SAR" };
const transfer = { _id: "s2", type: "Transportation", title: "Airport transfer", supplierName: "BEDLINK", netCost: 200, sellingPrice: 500, currency: "SAR" };

test("the quote is one line per travel service, cost and sell from the service", () => {
  const lines = linesFromServices([hotel, transfer]);
  assert.equal(lines.length, 2);
  assert.deepEqual(lines.map((line) => line.description), ["Madinah hotel", "Airport transfer"]);
  assert.deepEqual(lines.map((line) => line.serviceType), ["Hotel", "Transfer"]);
  assert.deepEqual(lines.map((line) => [line.netRate, line.sellingRate]), [[4800, 6600], [200, 500]]);
  assert.deepEqual(lines.map((line) => line.serviceId), ["s1", "s2"]);
});

test("a service type maps to the quote type that produces the same order item", () => {
  assert.equal(quoteTypeForService("Transportation"), "Transfer");
  assert.equal(quoteTypeForService("Activity"), "Tour");
  assert.equal(quoteTypeForService("Visa"), "Other");
  assert.equal(quoteTypeForService(undefined), "Other");
});

test("the quote takes the currency the services are priced in", () => {
  assert.equal(currencyFromServices([hotel, transfer]), "SAR");
  assert.equal(currencyFromServices([]), "USD");
});

test("a sell price typed on the line survives a sync while the service price is unchanged", () => {
  const lines = linesFromServices([hotel, transfer]);
  lines[0].sellingRate = 7100; // salesperson raised the hotel price in the quote
  const { lines: synced, changed } = syncDraftLines(lines, [hotel, transfer]);
  assert.equal(synced[0].sellingRate, 7100);
  assert.equal(synced[0].netRate, 4800);
  assert.equal(changed, false);
});

test("repricing a service moves the draft: cost always, sell price when the service's changed", () => {
  const lines = linesFromServices([hotel, transfer]);
  const { lines: synced, changed } = syncDraftLines(lines, [{ ...hotel, netCost: 5000, sellingPrice: 6900 }, transfer]);
  assert.equal(changed, true);
  assert.equal(synced[0].netRate, 5000);
  assert.equal(synced[0].sellingRate, 6900);
});

test("adding a service adds a line, removing one drops its line", () => {
  const added = syncDraftLines(linesFromServices([hotel]), [hotel, transfer]);
  assert.deepEqual(added.lines.map((line) => line.description), ["Madinah hotel", "Airport transfer"]);

  const removed = syncDraftLines(linesFromServices([hotel, transfer]), [hotel]);
  assert.deepEqual(removed.lines.map((line) => line.description), ["Madinah hotel"]);
  assert.equal(removed.changed, true);
});

test("a manual line is left alone", () => {
  const manual: DraftLine = { serviceType: "Other", description: "Visa fee", quantity: 1, netRate: 100, sellingRate: 150 };
  const { lines } = syncDraftLines([...linesFromServices([hotel]), manual], [hotel]);
  assert.deepEqual(lines.map((line) => line.description), ["Madinah hotel", "Visa fee"]);
  assert.equal(lines[1].serviceId, undefined);
});

test("saving a draft takes the cost from the service, never from the browser", () => {
  const tampered: DraftLine[] = [{ serviceId: "s1", serviceType: "Hotel", description: "anything", quantity: 3, netRate: 1, sellingRate: 7000 }];
  const priced = priceIncomingLines(tampered, [hotel]);
  assert.equal(priced[0].netRate, 4800);
  assert.equal(priced[0].sellingRate, 7000);
  assert.equal(priced[0].quantity, 1);
  assert.equal(priced[0].description, "Madinah hotel");
  assert.equal(priced[0].serviceSellingPrice, 6600);
});

test("a line pointing at a service that no longer exists becomes a plain line", () => {
  const priced = priceIncomingLines([{ serviceId: "gone", serviceType: "Other", description: "Old", quantity: 1, netRate: 10, sellingRate: 20 }], [hotel]);
  assert.equal(priced[0].serviceId, undefined);
  assert.equal(priced[0].sellingRate, 20);
});

test("a quote line that follows a service bills it once, even at a negotiated price", async () => {
  const { mergeQuotationAndServices } = await import("../lib/orderItemMerge.js");
  const merged = mergeQuotationAndServices(
    [{ serviceType: "Hotel", description: "Madinah hotel", quantity: 1, netRate: 4800, sellingRate: 7100, serviceId: "s1" }],
    [{ _id: "s1", type: "Hotel", title: "Madinah hotel", netCost: 4800, sellingPrice: 6600 }],
    { quotationVersion: 1, currency: "SAR" }
  );
  assert.equal(merged.items.length, 1);
  assert.equal(merged.items[0].salePrice, 7100);
  assert.equal(merged.warnings.length, 0);
});

test("a stored line (mongoose subdocument getters) is read field by field", async () => {
  // Spreading a subdocument loses every field: its values are getters on the prototype.
  const stored = Object.create({
    get serviceId() { return "s1"; },
    get serviceType() { return "Hotel"; },
    get description() { return "Madinah hotel"; },
    get supplierName() { return "BEDLINK"; },
    get quantity() { return 1; },
    get netRate() { return 4800; },
    get sellingRate() { return 6800; },
    get serviceSellingPrice() { return 6600; },
  });
  const { lines, changed } = syncDraftLines([stored as any], [hotel]);
  assert.equal(lines.length, 1, "the line must not be duplicated");
  assert.equal(lines[0].serviceId, "s1");
  assert.equal(lines[0].sellingRate, 6800);
  assert.equal(changed, false);
});
