import assert from "node:assert/strict";
import test from "node:test";

import { CustomerProfile } from "../models/CustomerProfile.js";

test("a client profile's email is unique per owner only when there is an email", () => {
  const entry = CustomerProfile.schema
    .indexes()
    .find(([keys]) => (keys as any).owner === 1 && (keys as any).email === 1);

  assert.ok(entry, "the (owner, email) index must exist");
  const [, options] = entry!;
  assert.equal(options.unique, true);
  // Without the partial filter, two clients with no email collide on "" and the sale fails.
  assert.deepEqual(options.partialFilterExpression, { email: { $gt: "" } });
});
