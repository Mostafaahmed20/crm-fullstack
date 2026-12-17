import mongoose, { Schema } from "mongoose";

/**
 * Team-wide settings that used to live in each browser's localStorage, where every user could edit
 * them and nobody else ever saw the change. Customer rules decide whether a duplicate client is
 * refused and whether only an admin may edit or delete one, so they belong on the server where they
 * are enforced and where an administrator owns them.
 */
export type CustomerRules = {
  duplicateMode: "block" | "warn";
  requireEmail: boolean;
  requireLocation: boolean;
  requireDecisionRole: boolean;
  adminOnlyEdit: boolean;
  adminOnlyDelete: boolean;
};

export const DEFAULT_CUSTOMER_RULES: CustomerRules = {
  duplicateMode: "block",
  requireEmail: false,
  requireLocation: false,
  requireDecisionRole: false,
  adminOnlyEdit: false,
  adminOnlyDelete: true,
};

export interface AppSetting extends mongoose.Document {
  key: string;
  customerRules: CustomerRules;
  updatedBy?: mongoose.Types.ObjectId;
}

const appSettingSchema = new Schema<AppSetting>(
  {
    key: { type: String, required: true, unique: true },
    customerRules: {
      duplicateMode: { type: String, enum: ["block", "warn"], default: "block" },
      requireEmail: { type: Boolean, default: false },
      requireLocation: { type: Boolean, default: false },
      requireDecisionRole: { type: Boolean, default: false },
      adminOnlyEdit: { type: Boolean, default: false },
      adminOnlyDelete: { type: Boolean, default: true },
    },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

export const AppSetting = mongoose.model<AppSetting>("AppSetting", appSettingSchema);

/** The team's customer rules, with the defaults filled in when nothing has been saved yet. */
export async function getCustomerRules(): Promise<CustomerRules> {
  const setting = await AppSetting.findOne({ key: "customerRules" }).lean() as any;
  return { ...DEFAULT_CUSTOMER_RULES, ...(setting?.customerRules || {}) };
}
