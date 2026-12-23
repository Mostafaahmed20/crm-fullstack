import mongoose from "mongoose";
import { demoScopeActive, isDemoScope } from "./demoContext.js";

/**
 * The demo boundary lives in the query layer, not in the screens.
 *
 * Every collection gets a `demo` flag. A demo session can only read and write records where the
 * flag is true; a real session can only read and write records where it is not. Because the filter
 * is attached to the model itself, a route that forgets to think about demo data still cannot leak
 * it: the query it runs is already scoped.
 *
 * Sign-in, registration, background jobs and scripts run with no scope at all, so they see
 * everything and behave exactly as before.
 */
const DEMO_ONLY = { demo: true } as const;
const REAL_ONLY = { demo: { $ne: true } } as const;

/** App-wide configuration and number counters are shared, not client records. */
const UNSCOPED_MODELS = new Set(["AppSetting", "Counter"]);

/**
 * Accounts are only hidden from the demo side. A real session keeps seeing every account, so an
 * administrator can still manage the demo account from the Users page; the demo account can never
 * see a real colleague's name, address or role.
 */
const DEMO_ONLY_MODELS = new Set(["User"]);

const SCOPED_QUERY_HOOKS = /^(find|findOne|count|update|delete|replace)/;

function scopeFilter(modelName: string): Record<string, unknown> | null {
  if (!demoScopeActive()) return null;
  if (isDemoScope()) return { ...DEMO_ONLY };
  if (DEMO_ONLY_MODELS.has(modelName)) return null;
  return { ...REAL_ONLY };
}

function modelNameOf(target: any): string {
  return String(target?.model?.modelName || target?.constructor?.modelName || "");
}

mongoose.plugin((schema) => {
  schema.add({ demo: { type: Boolean, default: false, index: true } });

  const applyScope = function (this: any) {
    if (UNSCOPED_MODELS.has(modelNameOf(this))) return;
    const filter = scopeFilter(modelNameOf(this));
    if (!filter) return;
    const current = typeof this.getFilter === "function" ? this.getFilter() : {};
    if (typeof this.setQuery === "function") {
      this.setQuery({ ...current, ...filter });
    } else if (typeof this.where === "function") {
      this.where(filter);
    }
  };

  schema.pre(SCOPED_QUERY_HOOKS, applyScope);
  schema.pre("distinct", applyScope);

  // Anything a demo session creates belongs to the demo world, so it stays inside it.
  schema.pre("validate", function (this: any, next) {
    if (!UNSCOPED_MODELS.has(modelNameOf(this)) && isDemoScope()) {
      this.set("demo", true);
    }
    next();
  });

  schema.pre("insertMany", function (this: any, next, docs) {
    if (!UNSCOPED_MODELS.has(modelNameOf(this)) && isDemoScope()) {
      const list = Array.isArray(docs) ? docs : [docs];
      for (const doc of list) {
        if (doc && typeof doc === "object") doc.demo = true;
      }
    }
    next();
  });
});
