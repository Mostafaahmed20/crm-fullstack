import assert from "node:assert/strict";
import test from "node:test";

import { parseLeadMessage } from "./leadParser.js";

test("reads a Saudi number written with a country code", () => {
  const parsed = parseLeadMessage("Ahmed Ali\n+966 53 300 2349\nمحتاج عمرة لشخصين");
  assert.equal(parsed.phone, "+966 53 300 2349");
  assert.equal(parsed.name, "Ahmed Ali");
  assert.equal(parsed.request, "محتاج عمرة لشخصين");
});

test("reads a Gulf number written with 00971 and keeps the rest as the request", () => {
  const parsed = parseLeadMessage("00971 50 123 4567\nعايز حجز فندق في دبي ٣ ليالي");
  assert.equal(parsed.phone, "00971 50 123 4567");
  assert.equal(parsed.name, "00971 50 123 4567");
  assert.match(parsed.request, /دبي/);
});

test("reads an Egyptian local number starting with 0", () => {
  const parsed = parseLeadMessage("Name: Mostafa\n01001234567\nمحتاج تفاصيل السعر");
  assert.equal(parsed.phone, "01001234567");
  assert.equal(parsed.name, "Mostafa");
  assert.equal(parsed.request, "محتاج تفاصيل السعر");
});

test("reads an Egyptian number written with 0020", () => {
  const parsed = parseLeadMessage("عميل جديد\n0020 100 123 4567\nعايز فيزا");
  assert.equal(parsed.phone, "0020 100 123 4567");
  assert.equal(parsed.name, "عميل جديد");
  assert.equal(parsed.request, "عايز فيزا");
});

test("keeps the message as the request when there is no number and invents no name", () => {
  const parsed = parseLeadMessage("عايز أعرف أسعار العمرة في رمضان");
  assert.equal(parsed.phone, "");
  assert.equal(parsed.name, "Client");
  assert.equal(parsed.request, "عايز أعرف أسعار العمرة في رمضان");
});

test("prefers the mobile number with a country code when the message has several numbers", () => {
  const parsed = parseLeadMessage("سعر الغرفة 1200 ريال\nكلمني على +966 55 987 6543\nأو 011 234 5678");
  assert.equal(parsed.phone, "+966 55 987 6543");
  assert.equal(parsed.name, "+966 55 987 6543");
  assert.match(parsed.request, /1200/);
});

test("does not treat a year or a price as a phone number", () => {
  const parsed = parseLeadMessage("رحلة 2026-03-15\nالميزانية 5000");
  assert.equal(parsed.phone, "");
  assert.equal(parsed.name, "Client");
});

test("reads the client name written inside the sentence", () => {
  const parsed = parseLeadMessage(
    "السلام عليكم، أنا أحمد بيلدي 0560547240\nعايز أسعار المدينة من 19 ل 22 ديسمبر، غرفتين و 7 أشخاص"
  );
  assert.equal(parsed.phone, "0560547240");
  assert.equal(parsed.name, "أحمد بيلدي");
  assert.match(parsed.request, /المدينة/);
});

test("reads an English name written inside the sentence", () => {
  const parsed = parseLeadMessage("hi, this is Ahmed Ali, I need a hotel in Madinah for 7 people");
  assert.equal(parsed.name, "Ahmed Ali");
});

test("falls back to the phone number when the message has no name", () => {
  const parsed = parseLeadMessage("0560547240\nمحتاج فندق في المدينة");
  assert.equal(parsed.phone, "0560547240");
  assert.equal(parsed.name, "0560547240");
});

test("keeps a name that contains a number instead of titling the case with the phone", () => {
  const parsed = parseLeadMessage("Ahmed 2\n+966 53 300 2349\nمحتاج عمرة");
  assert.equal(parsed.name, "Ahmed 2");
  assert.equal(parsed.phone, "+966 53 300 2349");
});

test("drops a date glued to the name and keeps the Arabic name", () => {
  const parsed = parseLeadMessage("Name: محمد العتيبي 2026-03-15\n+966 55 111 2233");
  assert.equal(parsed.name, "محمد العتيبي");
});

test("a phone label is not left hanging in the request", () => {
  const parsed = parseLeadMessage("فهد\nرقم الجوال:\n+966 50 999 8877\nعايز فيزا");
  assert.equal(parsed.phone, "+966 50 999 8877");
  assert.equal(parsed.name, "فهد");
  assert.doesNotMatch(parsed.request, /رقم الجوال/);
});
