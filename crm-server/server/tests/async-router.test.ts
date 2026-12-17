import assert from "node:assert/strict";
import test from "node:test";

import { installAsyncErrorForwarding } from "../lib/asyncRouter.js";

function fakeRouter() {
  const registered: any[] = [];
  const router: any = {};
  for (const method of ["get", "post", "put", "patch", "delete", "all", "use"]) {
    router[method] = (...args: any[]) => {
      const handler = args.find((arg) => typeof arg === "function");
      registered.push(handler);
    };
  }
  return { router, registered };
}

test("a rejected promise in an async route reaches next() instead of ending the process", async () => {
  const { router, registered } = fakeRouter();
  installAsyncErrorForwarding(router);
  router.get("/boom", async () => {
    throw new Error("query failed deep in the route");
  });

  let captured: any = null;
  registered[0]({}, {}, (error: any) => { captured = error; });
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(captured?.message, "query failed deep in the route");
});

test("a synchronous throw is forwarded too", async () => {
  const { router, registered } = fakeRouter();
  installAsyncErrorForwarding(router);
  router.get("/sync-boom", () => {
    throw new Error("sync failure");
  });

  let captured: any = null;
  registered[0]({}, {}, (error: any) => { captured = error; });
  assert.equal(captured?.message, "sync failure");
});

test("an error handler keeps its four-argument shape so express still treats it as one", () => {
  const { router, registered } = fakeRouter();
  installAsyncErrorForwarding(router);
  const errorHandler = (error: any, _req: any, res: any, _next: any) => res.status(500).end();
  router.use(errorHandler);
  assert.equal(registered[0].length, 4);
});
