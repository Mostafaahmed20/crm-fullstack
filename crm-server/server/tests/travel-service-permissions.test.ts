import assert from "node:assert/strict";
import test from "node:test";

import { requireAnyWorkflowRoleOrBoardAdmin } from "../middleware/auth.js";

type Call = { status?: number; body?: any; passed: boolean };

function run(user: any, boardRole?: string): Call {
  const call: Call = { passed: false };
  const req: any = { user, boardRole };
  const res: any = {
    status(code: number) {
      call.status = code;
      return { json(body: any) { call.body = body; } };
    },
  };
  requireAnyWorkflowRoleOrBoardAdmin(["sales", "operations"])(req, res, () => { call.passed = true; });
  return call;
}

const person = (role: string, workflowRoles?: string[]) => ({ id: "u1", role, workflowRoles, emailVerified: true });

test("the owner of the board can price a request even without a department", () => {
  assert.equal(run(person("user", ["accounting"]), "admin").passed, true);
});

test("a sales user can add a travel service", () => {
  // what every account gets on sign-up: workflowRoles ["sales"]
  assert.equal(run(person("user", ["sales"]), "member").passed, true);
});

test("an operations user can add a travel service", () => {
  assert.equal(run(person("user", ["operations"]), "member").passed, true);
});

test("a global admin can add a travel service", () => {
  assert.equal(run(person("admin"), "observer").passed, true);
});

test("an accounting-only user still gets a clear refusal", () => {
  const call = run(person("user", ["accounting"]), "member");
  assert.equal(call.passed, false);
  assert.equal(call.status, 403);
  assert.equal(call.body.code, "WORKFLOW_ROLE_REQUIRED");
  assert.equal(call.body.message, "Sales or Operations role required");
  assert.deepEqual(call.body.requiredRoles, ["sales", "operations"]);
});
