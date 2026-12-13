import "dotenv/config";
import mongoose from "mongoose";
import { connectDB } from "../db.js";
import { CustomerProfile } from "../models/CustomerProfile.js";

async function migrateCustomerProfileIndexes() {
  await connectDB();
  try {
    const indexes = await CustomerProfile.collection.indexes();
    for (const index of indexes) {
      const keys = Object.keys(index.key || {}).sort().join(",");
      const isUnique = Boolean(index.unique);
      const isLegacyNameIndex = keys === "agencyName,owner" && isUnique;
      const isEmailIndex = keys === "email,owner" && isUnique;
      const allowsBlankEmail = Boolean(index.partialFilterExpression);

      if (isLegacyNameIndex || (isEmailIndex && !allowsBlankEmail)) {
        await CustomerProfile.collection.dropIndex(index.name!);
      }
    }

    await CustomerProfile.collection.createIndex(
      { owner: 1, email: 1 },
      {
        unique: true,
        name: "owner_1_email_1",
        partialFilterExpression: { email: { $type: "string", $gt: "" } },
      }
    );
    console.info("Customer profile indexes updated: names may repeat and email is unique only when provided.");
  } finally {
    await mongoose.disconnect();
  }
}

migrateCustomerProfileIndexes().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
