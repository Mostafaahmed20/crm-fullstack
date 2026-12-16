/**
 * Read-only audit for the duplicate money fields on a case.
 *
 * The card still carries paymentStatus, coveringStatus, sellToAgency, netPaidToHotel and
 * serviceOrders, all of which the sale also holds. Before anything is removed this reports, per
 * field, how many cards hold a value, how many agree with the sale, how many disagree, and how many
 * would lose data because the card is the only place the value exists.
 *
 * It never writes. Run it against a copy first:
 *   MONGODB_URI=... npx tsx migrations/audit-card-money-duplicates.ts
 *   MONGODB_URI=... npx tsx migrations/audit-card-money-duplicates.ts --json
 */
import mongoose from "mongoose";

import { auditCardMoneyFields, formatCardMoneyAudit } from "../lib/cardMoneyAudit.js";

const asJson = process.argv.includes("--json");

await mongoose.connect(process.env.MONGODB_URI || "mongodb://localhost:27017/trello");
try {
  const summary = await auditCardMoneyFields();
  console.log(asJson ? JSON.stringify(summary, null, 2) : formatCardMoneyAudit(summary));
} finally {
  await mongoose.disconnect();
}
