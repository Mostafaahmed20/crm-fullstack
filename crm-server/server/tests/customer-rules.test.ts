import assert from "node:assert/strict";
import test from "node:test";

import { DEFAULT_CUSTOMER_RULES } from "../models/AppSetting.js";

test("the team's customer rules have a value for every field the screens show", () => {
  assert.deepEqual(Object.keys(DEFAULT_CUSTOMER_RULES).sort(), [
    "adminOnlyDelete",
    "adminOnlyEdit",
    "duplicateMode",
    "requireDecisionRole",
    "requireEmail",
    "requireLocation",
  ]);
});

test("a duplicate client is refused by default, and deletion stays with an admin", () => {
  assert.equal(DEFAULT_CUSTOMER_RULES.duplicateMode, "block");
  assert.equal(DEFAULT_CUSTOMER_RULES.adminOnlyDelete, true);
});
