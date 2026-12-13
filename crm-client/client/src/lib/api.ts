// Compatibility barrel. The API clients now live in src/shared/api, one module per
// domain; this file keeps every existing `@/lib/api` import working.
export * from "@/shared/api";
