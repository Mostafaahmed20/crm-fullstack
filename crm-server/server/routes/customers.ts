import { Router, Response } from "express";
import {
  CustomerProfile,
  CUSTOMER_DECISION_ROLES,
} from "../models/CustomerProfile.js";
import {
  AuthRequest,
  authMiddleware,
  requireVerifiedEmail,
} from "../middleware/auth.js";
import { User } from "../models/User.js";
import { Order } from "../models/Order.js";
import { normalizeUserRole } from "../lib/accessControl.js";
import { OrderPayment } from "../models/OrderPayment.js";
import { getAccessibleOrderFilter, orderActor } from "../lib/orderAccess.js";
import { buildCustomerStatement, statementCurrencies } from "../lib/customerStatement.js";
import { getCustomerRules } from "../models/AppSetting.js";

const router = Router();

router.use(authMiddleware, requireVerifiedEmail);

async function isAdminUser(userId?: string): Promise<boolean> {
  if (!userId) return false;
  const user = await User.findById(userId).select("role");
  return normalizeUserRole((user as any)?.role) === "admin";
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizePhoneDigits(value: unknown): string {
  return String(value ?? "").replace(/[^0-9]/g, "");
}

async function findDuplicateCustomer({
  owner,
  agencyName,
  email,
  phone,
  excludeId,
}: {
  owner: string;
  agencyName?: string;
  email?: string;
  phone?: string;
  excludeId?: string;
}) {
  const base = excludeId ? { _id: { $ne: excludeId }, owner } : { owner };

  if (agencyName) {
    const byAgency = await CustomerProfile.findOne({
      ...base,
      agencyName: { $regex: `^${escapeRegex(agencyName)}$`, $options: "i" },
    }).select("_id");
    if (byAgency) {
      return { field: "agencyName" as const };
    }
  }

  if (email) {
    const byEmail = await CustomerProfile.findOne({
      ...base,
      email: email.toLowerCase(),
    }).select("_id");
    if (byEmail) {
      return { field: "email" as const };
    }
  }

  // A phone number is how the team recognises a returning client, so a second profile on the same
  // number is a mistake the person can fix, not a second client.
  const digits = normalizePhoneDigits(phone);
  if (digits.length >= 6) {
    const sameOwner = await CustomerProfile.find({ ...base }).select("_id phone").lean();
    const clash = sameOwner.find((entry: any) => normalizePhoneDigits(entry.phone) === digits);
    if (clash) {
      return { field: "phone" as const, id: String((clash as any)._id) };
    }
  }

  return null;
}

function duplicateMessage(field: "agencyName" | "email" | "phone") {
  if (field === "agencyName") return "Agency name already exists";
  if (field === "phone") return "Another client already has this phone number";
  return "Email already exists";
}

// GET /api/customers - Every client profile the team works with, newest first
router.get("/", async (req: AuthRequest, res: Response) => {
  try {
    // Clients belong to the team, not to whoever typed them in: a colleague has to find the number
    // the client already gave someone else, otherwise the same client is created twice.
    const customers = await CustomerProfile.find({})
      .sort({ createdAt: -1 })
      .limit(500);

    res.json(customers);
  } catch (error) {
    console.error("Get customers error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

// POST /api/customers - Create a customer profile for the current user
router.post("/", async (req: AuthRequest, res: Response) => {
  try {
    const {
      agencyName, customerName,
      phone, country, language, bookingValue,
      location,
      email,
      decisionRole,
    }: {
      agencyName?: string; customerName?: string;
      phone?: string; country?: string; language?: string; bookingValue?: string;
      location?: string;
      email?: string;
      decisionRole?: string;
    } = req.body || {};

    const displayName = String(customerName || agencyName || "").trim();
    if (!displayName) {
      return res.status(400).json({ message: "customerName is required" });
    }

    const normalizedLocation = String(location || "").trim();
    const normalizedEmail = String(email || "").trim().toLowerCase();
    const normalizedDecisionRole = String(decisionRole || "").trim() || "Decision Maker";

    if (!CUSTOMER_DECISION_ROLES.includes(normalizedDecisionRole as any)) {
      return res.status(400).json({
        message: "Invalid decisionRole",
        allowedValues: CUSTOMER_DECISION_ROLES,
      });
    }

    const normalizedAgencyName = displayName;

    const duplicate = await findDuplicateCustomer({
      owner: req.userId!,
      agencyName: normalizedAgencyName,
      email: normalizedEmail,
      phone,
    });
    const rules = await getCustomerRules();
    const missing = [
      ...(rules.requireEmail && !normalizedEmail ? ["email"] : []),
      ...(rules.requireLocation && !normalizedLocation ? ["location"] : []),
      ...(rules.requireDecisionRole && !normalizedDecisionRole ? ["decisionRole"] : []),
    ];
    if (missing.length) {
      return res.status(400).json({
        message: `The team's client rules require: ${missing.join(", ")}`,
        code: "CUSTOMER_RULES_REQUIRED",
        fields: missing,
      });
    }
    if (duplicate && rules.duplicateMode === "block") {
      return res.status(409).json({
        message: duplicateMessage(duplicate.field),
        code: duplicate.field === "phone" ? "CUSTOMER_PHONE_DUPLICATE" : "CUSTOMER_DUPLICATE",
        ...(duplicate.field === "phone" && "id" in duplicate ? { existingCustomerId: (duplicate as any).id } : {}),
      });
    }
    // "warn" keeps the duplicate but says so, so the team can merge the two later.
    const warnings = duplicate
      ? [{ field: duplicate.field, message: duplicateMessage(duplicate.field), ...(("id" in duplicate) ? { existingCustomerId: (duplicate as any).id } : {}) }]
      : [];

    const customer = new CustomerProfile({
      owner: req.userId,
      agencyName: normalizedAgencyName,
      customerName: normalizedAgencyName,
      phone: String(phone || "").trim(),
      country: String(country || "").trim(),
      language: String(language || "").trim(),
      bookingValue: String(bookingValue || "").trim(),
      location: normalizedLocation,
      email: normalizedEmail,
      decisionRole: normalizedDecisionRole as any,
    });

    await customer.save();
    res.status(201).json(warnings.length ? { ...customer.toJSON(), warnings } : customer);
  } catch (error: any) {
    if (error?.code === 11000) {
      const key = Object.keys(error?.keyPattern || {})[0];
      if (key === "email") {
        return res.status(409).json({
          message: String(req.body?.email || "").trim() ? "Email already exists" : "A client with this name already exists",
        });
      }
      if (key === "agencyName") {
        return res.status(409).json({ message: "Agency name already exists" });
      }
      return res.status(409).json({ message: "Customer profile already exists" });
    }
    console.error("Create customer error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

// GET /api/customers/:id/statement - The client's ledger: what they were charged, what they paid,
// and what is left. Built from the sales and the payments every time it is read, so it can never
// drift from them. Scoped to the sales this person may see, so a statement cannot show a colleague's
// client money to someone the Orders screen would hide it from.
router.get("/:id/statement", async (req: AuthRequest, res: Response) => {
  try {
    const customer = await CustomerProfile.findById(req.params.id).lean();
    if (!customer) return res.status(404).json({ message: "Client not found" });

    const orderFilter = await getAccessibleOrderFilter(orderActor(req));
    const orders = await Order.find({ customerId: customer._id, ...orderFilter })
      .select("_id orderNumber createdAt customerTotal currency status")
      .lean();

    const payments = orders.length
      ? await OrderPayment.find({ orderId: { $in: orders.map((order: any) => order._id) } })
          .select("orderId amount currency status paidAt refundedAt createdAt paymentMethod paymentReference")
          .lean()
      : [];

    const currencies = statementCurrencies(orders as any, payments as any);
    const requested = String(req.query.currency || "").trim().toUpperCase();
    const currency = currencies.includes(requested) ? requested : currencies[0] || requested || "USD";
    const from = String(req.query.from || "").trim();

    res.json({
      customer: {
        _id: customer._id,
        agencyName: (customer as any).agencyName,
        customerName: (customer as any).customerName || "",
        phone: (customer as any).phone || "",
        email: (customer as any).email || "",
      },
      currencies,
      ...buildCustomerStatement({ orders: orders as any, payments: payments as any, currency, from: from || undefined }),
    });
  } catch (error) {
    console.error("Customer statement error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

// PATCH /api/customers/:id - Update current user's customer profile
router.patch("/:id", async (req: AuthRequest, res: Response) => {
  try {
    const admin = await isAdminUser(req.userId);
    const rules = await getCustomerRules();
    if (rules.adminOnlyEdit && !admin) {
      return res.status(403).json({
        message: "Only an administrator can edit client profiles.",
        code: "CUSTOMER_ADMIN_ONLY",
      });
    }
    const customer = await CustomerProfile.findOne(
      admin ? { _id: req.params.id } : { _id: req.params.id, owner: req.userId }
    );

    if (!customer) {
      return res.status(404).json({ message: "Customer not found" });
    }

    const {
      agencyName, customerName,
      phone, country, language, bookingValue,
      location,
      email,
      decisionRole,
    }: {
      agencyName?: string; customerName?: string;
      phone?: string; country?: string; language?: string; bookingValue?: string;
      location?: string;
      email?: string;
      decisionRole?: string;
    } = req.body || {};

    // The two names are separate on purpose: editing the contact name used to erase the agency
    // name, and the agency is what the case and the quote show.
    if (customerName !== undefined) {
      const nextName = String(customerName).trim();
      if (!nextName) {
        return res.status(400).json({ message: "customerName cannot be empty" });
      }
      customer.customerName = nextName;
    }
    if (agencyName !== undefined) {
      const nextAgency = String(agencyName).trim();
      if (!nextAgency) {
        return res.status(400).json({ message: "agencyName cannot be empty" });
      }
      customer.agencyName = nextAgency;
    }

    if (location !== undefined) {
      if (!String(location).trim()) {
        return res.status(400).json({ message: "location cannot be empty" });
      }
      customer.location = String(location).trim();
    }

    if (email !== undefined) {
      if (!String(email).trim()) {
        return res.status(400).json({ message: "email cannot be empty" });
      }
      customer.email = String(email).trim().toLowerCase();
    }

    if (decisionRole !== undefined) {
      if (!String(decisionRole).trim()) {
        return res.status(400).json({ message: "decisionRole cannot be empty" });
      }
      if (!CUSTOMER_DECISION_ROLES.includes(String(decisionRole) as any)) {
        return res.status(400).json({
          message: "Invalid decisionRole",
          allowedValues: CUSTOMER_DECISION_ROLES,
        });
      }
      customer.decisionRole = String(decisionRole) as any;
    }

    if (phone !== undefined) customer.phone = String(phone).trim();
    if (country !== undefined) customer.country = String(country).trim();
    if (language !== undefined) customer.language = String(language).trim();
    if (bookingValue !== undefined) customer.bookingValue = String(bookingValue).trim();

    const duplicate = await findDuplicateCustomer({
      owner: req.userId!,
      agencyName: customer.agencyName,
      email: customer.email,
      phone: customer.phone,
      excludeId: req.params.id,
    });
    if (duplicate) {
      return res.status(409).json({
        message: duplicateMessage(duplicate.field),
        code: duplicate.field === "phone" ? "CUSTOMER_PHONE_DUPLICATE" : "CUSTOMER_DUPLICATE",
        ...(duplicate.field === "phone" && "id" in duplicate ? { existingCustomerId: (duplicate as any).id } : {}),
      });
    }

    const rulesAfter = await getCustomerRules();
    const missingAfter = [
      ...(rulesAfter.requireEmail && !String(customer.email || "").trim() ? ["email"] : []),
      ...(rulesAfter.requireLocation && !String(customer.location || "").trim() ? ["location"] : []),
      ...(rulesAfter.requireDecisionRole && !String(customer.decisionRole || "").trim() ? ["decisionRole"] : []),
    ];
    if (missingAfter.length) {
      return res.status(400).json({
        message: `The team's client rules require: ${missingAfter.join(", ")}`,
        code: "CUSTOMER_RULES_REQUIRED",
        fields: missingAfter,
      });
    }

    await customer.save();
    res.json(customer);
  } catch (error: any) {
    if (error?.code === 11000) {
      const key = Object.keys(error?.keyPattern || {})[0];
      if (key === "email") {
        return res.status(409).json({ message: "Email already exists" });
      }
      if (key === "agencyName") {
        return res.status(409).json({ message: "Agency name already exists" });
      }
      return res.status(409).json({ message: "Customer profile already exists" });
    }
    console.error("Update customer error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

// DELETE /api/customers/:id - Remove current user's customer profile
router.delete("/:id", async (req: AuthRequest, res: Response) => {
  try {
    // A client a sale points at is part of the money record: deleting the profile would leave the
    // sale without a name, so the sale keeps its client.
    const linkedOrders = await Order.countDocuments({ customerId: req.params.id });
    if (linkedOrders > 0) {
      return res.status(409).json({
        message: `This client is on ${linkedOrders === 1 ? "a sale" : `${linkedOrders} sales`}. A sale keeps its client; edit the profile instead of deleting it.`,
        code: "CUSTOMER_HAS_SALES",
      });
    }

    // Whoever created a client can delete it; an admin can delete any client on the team, and the
    // team's rules can keep deletion to administrators only.
    const admin = await isAdminUser(req.userId);
    const rules = await getCustomerRules();
    if (rules.adminOnlyDelete && !admin) {
      return res.status(403).json({
        message: "Only an administrator can delete client profiles.",
        code: "CUSTOMER_ADMIN_ONLY",
      });
    }
    const deleted = await CustomerProfile.findOneAndDelete(
      admin ? { _id: req.params.id } : { _id: req.params.id, owner: req.userId }
    );

    if (!deleted) {
      return res.status(404).json({ message: "Customer not found" });
    }

    res.json({ message: "Customer deleted" });
  } catch (error) {
    console.error("Delete customer error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

export default router;
