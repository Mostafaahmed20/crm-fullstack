import { Router, Response } from "express";
import { AppSetting, DEFAULT_CUSTOMER_RULES, getCustomerRules } from "../models/AppSetting.js";
import { AuthRequest, authMiddleware, requireVerifiedEmail } from "../middleware/auth.js";
import { requireGlobalAdmin } from "../middleware/globalAdmin.js";

const router = Router();

router.use(authMiddleware, requireVerifiedEmail);

const BOOLEAN_FIELDS = ["requireEmail", "requireLocation", "requireDecisionRole", "adminOnlyEdit", "adminOnlyDelete"] as const;

// GET /api/settings/customer-rules - what the team's rules are right now
router.get("/customer-rules", async (_req: AuthRequest, res: Response) => {
  try {
    res.json({ customerRules: await getCustomerRules() });
  } catch (error) {
    console.error("Read customer rules error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

// PUT /api/settings/customer-rules - an administrator owns the rules
router.put("/customer-rules", requireGlobalAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const input = req.body?.customerRules ?? req.body ?? {};
    const current = await getCustomerRules();
    const next = { ...current };

    if (input.duplicateMode !== undefined) {
      const mode = String(input.duplicateMode).trim().toLowerCase();
      if (mode !== "block" && mode !== "warn") {
        return res.status(400).json({ message: 'duplicateMode must be "block" or "warn"' });
      }
      next.duplicateMode = mode;
    }
    for (const field of BOOLEAN_FIELDS) {
      if (input[field] !== undefined) {
        if (typeof input[field] !== "boolean") {
          return res.status(400).json({ message: `${field} must be true or false` });
        }
        next[field] = input[field];
      }
    }

    const saved = await AppSetting.findOneAndUpdate(
      { key: "customerRules" },
      { $set: { customerRules: next, updatedBy: req.userId } },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    ).lean();

    res.json({ customerRules: { ...DEFAULT_CUSTOMER_RULES, ...((saved as any)?.customerRules || {}) } });
  } catch (error) {
    console.error("Save customer rules error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

export default router;
