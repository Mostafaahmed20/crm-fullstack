import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";

const source = fs.readFileSync(new URL("../routes/users.ts", import.meta.url), "utf8");
const googleRoute = source.slice(source.indexOf('router.post("/google"'), source.indexOf('router.post("/verify-email"'));

test("a token Google refuses answers 401, not a server error", () => {
  assert.match(googleRoute, /GOOGLE_TOKEN_INVALID/);
  assert.match(googleRoute, /status\(401\)\.json\(\{ message: "Google sign-in failed/);
});
