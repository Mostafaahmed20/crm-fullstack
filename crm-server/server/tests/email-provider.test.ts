import assert from "node:assert/strict";
import test from "node:test";

import { emailProvider, parseSender, sendEmail } from "../lib/email.js";

test("a sender line becomes the name and address the provider wants", () => {
  assert.deepEqual(parseSender("TaskFlow CRM <onboarding@brevo.dev>"), { name: "TaskFlow CRM", email: "onboarding@brevo.dev" });
  assert.deepEqual(parseSender("no-reply@example.com"), { name: "TaskFlow CRM", email: "no-reply@example.com" });
  assert.deepEqual(parseSender("  <a@b.co>  "), { name: "TaskFlow CRM", email: "a@b.co" });
});

test("with no provider key nothing is reported as delivered", async () => {
  // The test environment sets neither BREVO_API_KEY nor RESEND_API_KEY.
  assert.equal(emailProvider(), "none");
  const result = await sendEmail({ to: "someone@example.com", subject: "hi", html: "<p>hi</p>" });
  assert.equal(result.delivered, false);
  assert.equal(result.provider, "none");
  assert.equal(result.delivered === false && result.reason, "email_not_configured");
});
