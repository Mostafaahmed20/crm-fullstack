import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";

// Signing up must not open the CRM: a new account starts switched off until an admin switches it on.
// The behaviour lives in the route, so this guards the source line that decides it.
test("a new account is created switched off unless it is the first account", () => {
  const source = fs.readFileSync(new URL("../routes/users.ts", import.meta.url), "utf8");
  assert.match(source, /isActive:\s*isFirstAccount/, "registration must not set isActive: true");
  assert.doesNotMatch(source, /emailVerified:\s*true,\s*\n\s*isActive:\s*true/);
});
