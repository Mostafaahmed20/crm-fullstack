// Compatibility shim: the travel service model now lives in modules/travel-services.
// Import from there in new code; this file keeps older imports working.
export * from "../modules/travel-services/travelService.schema.js";
