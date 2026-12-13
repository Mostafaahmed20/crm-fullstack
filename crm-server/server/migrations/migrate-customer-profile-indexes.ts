import "dotenv/config";
import { connectDB } from "../db.js";
import { CustomerProfile } from "../models/CustomerProfile.js";

/**
 * Client profiles can now be created from just a name and a phone number, so `email` may be empty.
 * The old unique index on (owner, email) blocks a second empty email; replace it with a partial
 * unique index that only covers real addresses. Existing documents and indexes are left intact
 * otherwise, and this is safe to re-run.
 */
async function migrateCustomerProfileIndexes() {
  await connectDB();
  try {
    const indexes = await CustomerProfile.collection.indexes();
    const emailIndex = indexes.find((index) => index.name === "owner_1_email_1");

    if (emailIndex && !emailIndex.partialFilterExpression) {
      await CustomerProfile.collection.dropIndex("owner_1_email_1");
      console.info("Dropped the legacy unique index owner_1_email_1.");
    }

    await CustomerProfile.collection.createIndex(
      { owner: 1, email: 1 },
      { unique: true, partialFilterExpression: { email: { $gt: "" } }, name: "owner_1_email_1" }
    );
    console.info("Ensured the partial unique index owner_1_email_1 (non-empty emails only).");

    const emptyEmails = await CustomerProfile.countDocuments({ email: "" });
    console.info(`${emptyEmails} client profile(s) currently have no email address.`);
  } finally {
    const mongoose = await import("mongoose");
    await mongoose.default.disconnect();
  }
}

migrateCustomerProfileIndexes().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
