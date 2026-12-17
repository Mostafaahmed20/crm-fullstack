import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";

const source = fs.readFileSync(new URL("../routes/users.ts", import.meta.url), "utf8");
const googleRoute = source.slice(source.indexOf('router.post("/google"'), source.indexOf('router.post("/verify-email"'));

test("a Google sign-up starts switched off, like any other new account", () => {
  assert.match(googleRoute, /isActive:\s*isFirstAccount/);
  assert.doesNotMatch(googleRoute, /emailVerified:\s*true,\s*\n\s*\.\.\.\(isFirstAccount/);
});

test("a switched-off account cannot sign in through Google either", () => {
  assert.match(googleRoute, /isActive === false/);
  assert.match(googleRoute, /ACCOUNT_DISABLED/);
});
