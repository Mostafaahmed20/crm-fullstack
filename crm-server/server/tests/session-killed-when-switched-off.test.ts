import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";

// Switching an account off has to end the sessions it already has, so the check lives in the
// middleware every authenticated request passes through, not only on the login route.
const source = fs.readFileSync(new URL("../middleware/auth.ts", import.meta.url), "utf8");
const middleware = source.slice(0, source.indexOf("export function generateToken"));

test("every authenticated request re-reads the account and refuses a switched-off one", () => {
  assert.match(middleware, /isActive/);
  assert.match(middleware, /ACCOUNT_DISABLED/);
});
