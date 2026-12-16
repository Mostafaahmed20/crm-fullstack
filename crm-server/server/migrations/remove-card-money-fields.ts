/**
 * Removes the money fields the card still carries, once the sale provably holds everything.
 *
 * The gate is the audit in lib/cardMoneyAudit.ts: the removal runs only when no card disagrees with
 * its sale (differs = 0) and no card holds a value the sale does not (only on card = 0). Anything
 * else is refused, with the fields and samples printed, because those are the cases where a removal
 * would delete the only record of a figure.
 *
 * Dry run by default:
 *   MONGODB_URI=... npx tsx migrations/remove-card-money-fields.ts
 * Apply (refuses unless the audit is clean):
 *   MONGODB_URI=... npx tsx migrations/remove-card-money-fields.ts --apply
 * Undo, from the backup this script writes before touching anything:
 *   MONGODB_URI=... npx tsx migrations/remove-card-money-fields.ts --rollback
 *
 * The backup is written twice: as JSON next to the working directory, and as documents in the
 * `cards_money_backup` collection so the restore is a query, not a file hunt.
 */
import fs from "node:fs";
import path from "node:path";
import mongoose from "mongoose";

import { Card } from "../models/Card.js";
import { REMOVED_MONEY_FIELDS, auditCardMoneyFields, cardMoneyRemovalBlockers, formatCardMoneyAudit } from "../lib/cardMoneyAudit.js";

const REMOVED_FIELDS = REMOVED_MONEY_FIELDS;
const BACKUP_COLLECTION = "cards_money_backup";

const args = new Set(process.argv.slice(2));
const apply = args.has("--apply");
const rollback = args.has("--rollback");
const asJson = args.has("--json");

type BackupRow = {
  cardId: mongoose.Types.ObjectId;
  orderId: mongoose.Types.ObjectId | string | null;
  fields: Record<string, unknown>;
  takenAt: Date;
};

function projection() {
  return Object.fromEntries([["title", 1], ["orderId", 1], ...REMOVED_FIELDS.map((field) => [field, 1])]);
}

async function runRollback() {
  const collection = mongoose.connection.collection(BACKUP_COLLECTION);
  const rows = await collection.find({}).toArray();
  let restored = 0;
  for (const row of rows) {
    const fields = (row as any).fields || {};
    if (!Object.keys(fields).length) continue;
    await Card.collection.updateOne({ _id: (row as any).cardId }, { $set: fields });
    restored += 1;
  }
  console.log(`restored ${restored} card(s) from ${BACKUP_COLLECTION}`);
}

async function main() {
  if (rollback) {
    await runRollback();
    return;
  }

  const summary = await auditCardMoneyFields();
  const blockers = cardMoneyRemovalBlockers(summary);
  const holding = await Card.collection.countDocuments({ $or: REMOVED_FIELDS.map((field) => ({ [field]: { $exists: true } })) });

  if (!apply) {
    console.log(formatCardMoneyAudit(summary));
    console.log("");
    console.log(`cards still holding one of the removed fields: ${holding}`);
    console.log(blockers.length ? `removal would be refused: ${blockers.join("; ")}` : "removal would go ahead: the sale holds every value");
    return;
  }

  if (blockers.length) {
    console.log(formatCardMoneyAudit(summary));
    console.error("");
    console.error("Refusing to remove: the sale does not hold every value yet.");
    for (const blocker of blockers) console.error(`  - ${blocker}`);
    process.exitCode = 1;
    return;
  }

  const docs = await Card.collection.find({ $or: REMOVED_FIELDS.map((field) => ({ [field]: { $exists: true } })) }, { projection: projection() }).toArray();
  const takenAt = new Date();
  const rows: BackupRow[] = docs.map((doc: any) => ({
    cardId: doc._id,
    orderId: doc.orderId || null,
    fields: Object.fromEntries(REMOVED_FIELDS.filter((field) => doc[field] !== undefined).map((field) => [field, doc[field]])),
    takenAt,
  })).filter((row) => Object.keys(row.fields).length > 0);

  const backupDir = path.resolve(process.cwd(), "backups");
  fs.mkdirSync(backupDir, { recursive: true });
  const backupFile = path.join(backupDir, `card-money-${takenAt.toISOString().replace(/[:.]/g, "-")}.json`);
  fs.writeFileSync(backupFile, JSON.stringify(rows, null, 2));
  if (rows.length) {
    const collection = mongoose.connection.collection(BACKUP_COLLECTION);
    await collection.deleteMany({});
    await collection.insertMany(rows.map((row) => ({ ...row })) as any);
  }

  const unset = Object.fromEntries(REMOVED_FIELDS.map((field) => [field, ""]));
  const result = await Card.collection.updateMany(
    { $or: REMOVED_FIELDS.map((field) => ({ [field]: { $exists: true } })) },
    { $unset: unset }
  );

  const report = {
    cardsBackedUp: rows.length,
    cardsChanged: result.modifiedCount,
    backupFile,
    backupCollection: BACKUP_COLLECTION,
  };
  if (asJson) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`backed up ${report.cardsBackedUp} card(s) to ${backupFile} and ${BACKUP_COLLECTION}`);
    console.log(`removed the money fields from ${report.cardsChanged} card(s)`);
    console.log("undo with: npx tsx migrations/remove-card-money-fields.ts --rollback");
  }
}

await mongoose.connect(process.env.MONGODB_URI || "mongodb://localhost:27017/trello");
try {
  await main();
} finally {
  await mongoose.disconnect();
}
