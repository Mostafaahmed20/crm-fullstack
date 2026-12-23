import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { User } from "../models/User.js";
import { env } from "../config/env.js";
import { isDemoRole, normalizeUserRole, normalizeWorkflowRoles } from "../lib/accessControl.js";
import { runWithDemoScope } from "../lib/demoContext.js";

const JWT_SECRET = env.JWT_SECRET;

export interface AuthRequest extends Request {
  userId?: string;
  user?: {
    id: string;
    role: "user" | "admin";
    workflowRoles: Array<"sales" | "operations" | "accounting">;
    emailVerified: boolean;
    canViewAllAnalytics: boolean;
    /** A demo session reads and writes only records marked demo. */
    demo: boolean;
    username?: string;
    email?: string;
  };
}

export async function authMiddleware(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ message: "No token provided" });
  }

  const token = authHeader.split(" ")[1];
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as { userId: string };
    const user = await User.findById(decoded.userId).select(
      "_id role workflowRoles emailVerified canViewAllAnalytics isActive username email"
    );
    if (!user) {
      return res.status(401).json({ message: "User not found" });
    }
    // Read fresh on every request: switching an account off ends its sessions immediately, instead
    // of leaving a token that still works until it expires.
    if ((user as any).isActive === false) {
      return res.status(403).json({
        message: "This account is turned off. Ask an admin to switch it back on.",
        code: "ACCOUNT_DISABLED",
      });
    }
    req.userId = String(user._id);
    const demo = isDemoRole(user.role);
    req.user = {
      id: String(user._id),
      role: normalizeUserRole(user.role),
      workflowRoles: normalizeWorkflowRoles((user as any).workflowRoles, user.role),
      emailVerified: Boolean(user.emailVerified),
      canViewAllAnalytics: Boolean((user as any).canViewAllAnalytics),
      demo,
      username: user.username,
      email: user.email,
    };
    // Everything the rest of this request reads or writes is scoped from here on: a demo session
    // sees only demo records, and a real session never sees them.
    return runWithDemoScope(demo, next);
  } catch {
    return res.status(401).json({ message: "Invalid token" });
  }
}

export function generateToken(userId: string): string {
  // A month-long session in localStorage was too much for a CRM holding client phone numbers.
  return jwt.sign({ userId }, JWT_SECRET, { expiresIn: "7d" });
}

export async function requireVerifiedEmail(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  if (!req.userId) {
    return res.status(401).json({ message: "Unauthorized" });
  }

  if (req.user) {
    // Verification mail is gone: a new account is usable straight away, and what an admin controls
    // is whether the account is switched on at all.
    if ((req.user as any).isActive === false) {
      return res.status(403).json({
        message: "This account is turned off. Ask an admin to switch it back on.",
        code: "ACCOUNT_DISABLED",
      });
    }
    return next();
  }

  try {
    const user = await User.findById(req.userId).select("isActive");
    if (!user) {
      return res.status(401).json({ message: "User not found" });
    }
    // The account's on/off switch is what an admin owns now, not an email nobody can receive.
    if ((user as any).isActive === false) {
      return res.status(403).json({
        message: "This account is turned off. Ask an admin to switch it back on.",
        code: "ACCOUNT_DISABLED",
      });
    }
    next();
  } catch {
    return res.status(500).json({ message: "Server error" });
  }
}

export function requireWorkflowRole(required: "sales" | "operations" | "accounting") {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (req.user?.role === "admin" || req.user?.workflowRoles?.includes(required)) return next();
    return res.status(403).json({ message: `${required[0].toUpperCase()}${required.slice(1)} role required`, code: "WORKFLOW_ROLE_REQUIRED", requiredRole: required });
  };
}

/**
 * Department roles, or the board's own admin (its owner).
 * Pricing a request is part of building the quote, so sales and operations both pass;
 * the person who owns the board always does, whatever departments are ticked for them.
 */
export function requireAnyWorkflowRoleOrBoardAdmin(required: Array<"sales" | "operations" | "accounting">) {
  return (req: AuthRequest & { boardRole?: string }, res: Response, next: NextFunction) => {
    if (req.user?.role === "admin" || req.boardRole === "admin") return next();
    if (required.some((role) => req.user?.workflowRoles?.includes(role))) return next();
    return res.status(403).json({
      message: `${required.map((role) => `${role[0].toUpperCase()}${role.slice(1)}`).join(" or ")} role required`,
      code: "WORKFLOW_ROLE_REQUIRED",
      requiredRoles: required,
    });
  };
}

export function requireAnyWorkflowRole(required: Array<"sales" | "operations" | "accounting">) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (req.user?.role === "admin" || required.some((role) => req.user?.workflowRoles?.includes(role))) return next();
    return res.status(403).json({
      message: `${required.map((role) => `${role[0].toUpperCase()}${role.slice(1)}`).join(" or ")} role required`,
      code: "WORKFLOW_ROLE_REQUIRED",
      requiredRoles: required,
    });
  };
}
