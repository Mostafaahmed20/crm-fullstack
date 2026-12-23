import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Which slice of the database the current request may touch.
 *
 * A demo account exists so the CRM can be shown to people who are not the agency: it reads and
 * writes only records marked `demo`, and every real account never sees those records. The answer
 * is decided once per request, in the auth middleware, and every model query reads it from here,
 * so no route has to remember it and no route can forget it.
 */
type DemoScope = { demo: boolean };

const storage = new AsyncLocalStorage<DemoScope>();

export function runWithDemoScope<T>(demo: boolean, fn: () => T): T {
  return storage.run({ demo }, fn);
}

/**
 * No scope means the caller is not an authenticated request (sign-in, registration, health check,
 * background job, script). Those are unscoped, which is what lets the demo account sign in at all.
 */
export function demoScopeActive(): boolean {
  return storage.getStore() !== undefined;
}

export function isDemoScope(): boolean {
  return storage.getStore()?.demo === true;
}
