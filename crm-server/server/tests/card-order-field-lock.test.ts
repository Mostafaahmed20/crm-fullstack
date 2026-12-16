import assert from "node:assert/strict";
import test from "node:test";

import { getChangedPostConversionCardFields } from "../lib/cardOrderFieldLock.js";

test("post-conversion card updates allow unchanged legacy fields but reject changed values", () => {
  const current = {
    bookingRef: "OLD-REF",
    hotelName: "Nile Ritz",
  };

  assert.deepEqual(getChangedPostConversionCardFields({ bookingRef: "OLD-REF", title: "Updated title" }, current), []);
  assert.deepEqual(getChangedPostConversionCardFields({ bookingRef: "NEW-REF" }, current), ["bookingRef"]);
  assert.deepEqual(getChangedPostConversionCardFields({ hotelName: "Four Seasons" }, current), ["hotelName"]);
});
