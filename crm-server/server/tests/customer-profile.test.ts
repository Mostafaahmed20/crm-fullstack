import assert from "node:assert/strict";
import test from "node:test";

import { countryFromPhone, customerNameFromCard, normalizePhoneDigits } from "../lib/customerProfile.js";

test("normalizePhoneDigits keeps only digits", () => {
  assert.equal(normalizePhoneDigits("+966 53 300 2349"), "966533002349");
  assert.equal(normalizePhoneDigits("(0020) 100-123-4567"), "00201001234567");
  assert.equal(normalizePhoneDigits(undefined), "");
});

test("countryFromPhone reads the dial code in any common format", () => {
  assert.equal(countryFromPhone("+966 53 300 2349"), "Saudi Arabia");
  assert.equal(countryFromPhone("00966533002349"), "Saudi Arabia");
  assert.equal(countryFromPhone("966533002349"), "Saudi Arabia");
  assert.equal(countryFromPhone("+20 100 123 4567"), "Egypt");
  assert.equal(countryFromPhone("+971 50 123 4567"), "United Arab Emirates");
});

test("countryFromPhone returns an empty string when the code is unknown", () => {
  assert.equal(countryFromPhone(""), "");
  assert.equal(countryFromPhone("12345"), "United States / Canada");
  assert.equal(countryFromPhone("+999 1 2345"), "");
});

test("customerNameFromCard prefers the agency name and never uses an email as a name", () => {
  assert.equal(customerNameFromCard({ agencyName: "Al Shohada Travel", requester: "Ahmed" }), "Al Shohada Travel");
  assert.equal(customerNameFromCard({ requester: "Ahmed Ali" }), "Ahmed Ali");
  assert.equal(customerNameFromCard({ requester: "lead@example.com", title: "Umrah package" }), "Umrah package");
  assert.equal(customerNameFromCard({}), "Client");
});
