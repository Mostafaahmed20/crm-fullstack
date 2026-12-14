import assert from "node:assert/strict";
import test from "node:test";

import { LEGACY_WORKFLOW_ROLES, hasWorkflowRole, normalizeWorkflowRoles } from "../lib/accessControl.js";

test("an account with no departments keeps sales and operations, never accounting", () => {
  assert.deepEqual(normalizeWorkflowRoles(undefined, "user"), LEGACY_WORKFLOW_ROLES);
  assert.deepEqual(normalizeWorkflowRoles(null, "user"), ["sales", "operations"]);
  assert.equal(hasWorkflowRole({ role: "user", workflowRoles: undefined }, "accounting"), false);
  assert.equal(hasWorkflowRole({ role: "user", workflowRoles: undefined }, "sales"), true);
});

test("accounting is only ever explicit", () => {
  assert.deepEqual(normalizeWorkflowRoles(["accounting"], "user"), ["accounting"]);
  assert.equal(hasWorkflowRole({ role: "user", workflowRoles: ["accounting"] }, "accounting"), true);
  assert.equal(hasWorkflowRole({ role: "user", workflowRoles: [] }, "accounting"), false);
  assert.equal(hasWorkflowRole({ role: "user", workflowRoles: [] }, "sales"), false);
});

test("a global admin holds every department", () => {
  assert.deepEqual(normalizeWorkflowRoles(undefined, "admin"), ["sales", "operations", "accounting"]);
  assert.equal(hasWorkflowRole({ role: "admin", workflowRoles: [] }, "accounting"), true);
});

test("unknown and duplicated departments are dropped", () => {
  assert.deepEqual(normalizeWorkflowRoles(["sales", "sales", "Finance", " accounting "], "user"), ["sales", "accounting"]);
});
