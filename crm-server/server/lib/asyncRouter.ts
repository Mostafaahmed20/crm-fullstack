import express from "express";

/**
 * Express 4 does not catch a rejected promise from an async route handler, so one failed query deep
 * inside a route could end the process: the browser saw the connection die and Railway restarted
 * the service (the 502s in the QA report). Installing this before any router is imported makes every
 * route hand its failure to the error handler instead.
 */
const METHODS = ["get", "post", "put", "patch", "delete", "all", "use"] as const;

function wrapHandler(handler: any) {
  // An error handler (four arguments) must keep its signature for Express to treat it as one.
  if (typeof handler !== "function" || handler.length === 4) return handler;
  return function wrapped(req: any, res: any, next: any) {
    try {
      const result = handler(req, res, next);
      // Hand the failure to express; never return the promise, so no caller can await a rejection
      // that is already being handled.
      if (result && typeof result.then === "function") result.catch(next);
      return undefined;
    } catch (error) {
      next(error);
      return undefined;
    }
  };
}

export function installAsyncErrorForwarding(router: any = express.Router) {
  for (const method of METHODS) {
    const original = router[method];
    if (!original || original.__wrappedByCrm) continue;
    const patched = function (this: any, ...args: any[]) {
      return original.apply(this, args.map((arg) => (Array.isArray(arg) ? arg.map(wrapHandler) : wrapHandler(arg))));
    };
    patched.__wrappedByCrm = true;
    router[method] = patched;
  }
}

installAsyncErrorForwarding();
