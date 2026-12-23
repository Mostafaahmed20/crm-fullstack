import { Router, Request, Response } from "express";
import crypto from "crypto";
import { OAuth2Client } from "google-auth-library";
import { User } from "../models/User.js";
import { AuthRequest, authMiddleware, generateToken, requireVerifiedEmail } from "../middleware/auth.js";
import { requireGlobalAdmin } from "../middleware/globalAdmin.js";
import { env } from "../config/env.js";
import {
  loginRateLimit,
  registerRateLimit,
  forgotPasswordRateLimit,
  resetPasswordRateLimit,
  googleRateLimit,
} from "../middleware/rateLimit.js";
import {
  sendEmail,
  buildEmailVerificationEmail,
  buildPasswordResetEmail,
} from "../lib/email.js";
import { isDemoRole, normalizeUserRole } from "../lib/accessControl.js";
import { normalizeWorkflowRoles, WORKFLOW_ROLES } from "../lib/accessControl.js";
import { writeAuditEvent } from "../lib/audit.js";

const router = Router();
const GOOGLE_CLIENT_ID = env.GOOGLE_CLIENT_ID;
const googleClient = GOOGLE_CLIENT_ID ? new OAuth2Client(GOOGLE_CLIENT_ID) : null;

const hashToken = (token: string) =>
  crypto.createHash("sha256").update(token).digest("hex");

const createRawToken = () => crypto.randomBytes(32).toString("hex");

/**
 * A temporary password an admin can read out loud once.
 *
 * 16 characters from an unambiguous alphabet (no O/0, l/1/I), guaranteed to carry upper, lower,
 * digit and symbol so it passes whatever the person's next password rule is.
 */
function createTemporaryPassword(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const symbols = "!@#$%&*?";
  const pick = (set: string) => set[crypto.randomInt(set.length)];
  const chars = [pick("ABCDEFGHJKLMNPQRSTUVWXYZ"), pick("abcdefghijkmnopqrstuvwxyz"), pick("23456789"), pick(symbols)];
  while (chars.length < 16) chars.push(pick(alphabet));
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}
const isProd = env.IS_PROD;
const appBaseUrl = env.APP_BASE_URL;
const GOOGLE_ACCOUNT_RECOVERY_URL = "https://accounts.google.com/signin/recovery";
const GLOBAL_USER_ROLES = ["user", "admin"] as const;

async function trySendEmailWithFallback({
  to,
  subject,
  html,
  text,
  fallbackPath,
  fallbackToken,
}: {
  to: string;
  subject: string;
  html: string;
  text?: string;
  fallbackPath: string;
  fallbackToken: string;
}) {
  // sendEmail reports what happened instead of throwing, so one place decides what a caller sees:
  // a message the provider never accepted is a failure, never a quiet success.
  const result = await sendEmail({ to, subject, html, text });
  if (result.delivered) return { delivered: true as const };

  const message = result.reason || "email_delivery_failed";
  const url = `${appBaseUrl}${fallbackPath}?token=${encodeURIComponent(fallbackToken)}&email=${encodeURIComponent(to)}`;
  if (isProd) {
    console.error(`[EMAIL-SEND-FAILED] Could not send email to ${to}. Provider: ${result.provider}. Reason: ${message}`);
    return { delivered: false as const, reason: message };
  }

  console.warn(
    `[EMAIL-DEV-FALLBACK] Could not send email to ${to}. Reason: ${message}. Open this URL manually: ${url}`
  );
  return { delivered: false as const, devUrl: url, reason: message };
}

function toAdminUserSummary(user: any) {
  return {
    _id: user._id,
    username: user.username,
    email: user.email,
    role: normalizeUserRole(user.role),
    demo: isDemoRole(user.role),
    workflowRoles: normalizeWorkflowRoles((user as any).workflowRoles, user.role),
    canViewAllAnalytics: Boolean(user.canViewAllAnalytics),
    emailVerified: Boolean(user.emailVerified),
    isActive: user.isActive !== false,
    mustChangePassword: user.mustChangePassword === true,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

// POST /api/users/register
router.post("/register", registerRateLimit, async (req: Request, res: Response) => {
  try {
    const { username, email, password } = req.body;

    if (!username || !email || !password) {
      return res
        .status(400)
        .json({ message: "Username, email and password are required" });
    }
    if (String(password).length < 8) {
      return res.status(400).json({ message: "Password must be at least 8 characters" });
    }

    const normalizedEmail = String(email).toLowerCase().trim();
    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      if (existingUser.authProvider === "google") {
        return res.status(400).json({
          message: "This email is registered with Google. Continue with Google Sign-In.",
          code: "USE_GOOGLE_LOGIN",
        });
      }
      return res.status(400).json({ message: "Email already in use" });
    }

    // A fresh install has no administrator at all, and only an administrator can open the
    // Users page and hand out departments. So the first account owns the install.
    const isFirstAccount = (await User.estimatedDocumentCount()) === 0;

    // Signing up does not open the CRM. A new account starts switched off: an administrator has to
    // switch it on from the Users page, so nobody on the internet can read boards, cases and client
    // phone numbers just by creating an account. The first account owns a fresh install, so it
    // starts switched on and can switch everyone else on.
    const user = new User({
      username: String(username).trim(),
      email: normalizedEmail,
      password,
      ...(isFirstAccount ? { role: "admin" } : {}),
      workflowRoles: ["sales"],
      authProvider: "local",
      // Stored as unverified: no verification mail is sent, and the on/off switch below is what an
      // administrator owns. Nothing else gates sign-in, so flipping isActive in the database is
      // enough to let the account in.
      emailVerified: false,
      isActive: isFirstAccount,
    });
    await user.save();

    return res.status(201).json({
      message: isFirstAccount
        ? "Account created. You can sign in now."
        : "Account created. An administrator has to switch it on before you can sign in.",
      requiresActivation: !isFirstAccount,
    });
  } catch (error) {
    console.error("Register error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

// GET /api/users/me - the caller's current access, so a granted department takes effect without a
// fresh sign-in. The screen reads this on load instead of trusting what it stored at login.
router.get("/me", authMiddleware, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const user = await User.findById(req.userId).select(
      "_id username email role workflowRoles canViewAllAnalytics isActive mustChangePassword"
    );
    if (!user) return res.status(404).json({ message: "User not found" });
    res.json({
      user: {
        _id: user._id,
        username: user.username,
        email: user.email,
        role: normalizeUserRole(user.role),
        demo: isDemoRole(user.role),
        workflowRoles: normalizeWorkflowRoles((user as any).workflowRoles, user.role),
        canViewAllAnalytics: Boolean((user as any).canViewAllAnalytics),
        isActive: (user as any).isActive !== false,
        mustChangePassword: (user as any).mustChangePassword === true,
      },
    });
  } catch (error) {
    console.error("Read current user error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

// POST /api/users/login
router.post("/login", loginRateLimit, async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res
        .status(400)
        .json({ message: "Email and password are required" });
    }

    const user = await User.findOne({ email: String(email).toLowerCase().trim() });
    if (!user) {
      return res.status(401).json({ message: "Invalid email or password" });
    }
    if (user.authProvider === "google") {
      return res.status(400).json({
        message: "This account uses Google Sign-In. Continue with Google.",
        code: "USE_GOOGLE_LOGIN",
      });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({ message: "Invalid email or password" });
    }

    if ((user as any).isActive === false) {
      return res.status(403).json({
        message: "This account is turned off. Ask an admin to switch it back on.",
        code: "ACCOUNT_DISABLED",
      });
    }

    const token = generateToken(String(user._id));
    res.json({
      token,
      user: {
        _id: user._id,
        username: user.username,
        email: user.email,
        role: normalizeUserRole(user.role),
        demo: isDemoRole(user.role),
        workflowRoles: normalizeWorkflowRoles((user as any).workflowRoles, user.role),
        canViewAllAnalytics: Boolean((user as any).canViewAllAnalytics),
        mustChangePassword: (user as any).mustChangePassword === true,
      },
    });
  } catch (error) {
    console.error("Login error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

// POST /api/users/google
router.post("/google", googleRateLimit, async (req: Request, res: Response) => {
  try {
    const { idToken } = req.body;
    if (!idToken) {
      return res.status(400).json({ message: "Google credential is required" });
    }
    if (!googleClient || !GOOGLE_CLIENT_ID) {
      // A deployment without Google sign-in is not a server fault the user can retry into.
      return res.status(503).json({
        message: "Google sign-in is not set up on this server. Sign in with your email and password.",
        code: "GOOGLE_LOGIN_NOT_CONFIGURED",
      });
    }

    let ticket;
    try {
      ticket = await googleClient.verifyIdToken({
        idToken,
        audience: GOOGLE_CLIENT_ID,
      });
    } catch {
      // A token Google refuses is the caller's problem, not a server fault.
      return res.status(401).json({ message: "Google sign-in failed. Try again.", code: "GOOGLE_TOKEN_INVALID" });
    }
    const payload = ticket.getPayload();
    if (!payload?.email || !payload?.sub) {
      return res.status(400).json({ message: "Invalid Google token" });
    }

    const email = String(payload.email).toLowerCase().trim();
    const googleId = payload.sub;
    const displayName = payload.name || email.split("@")[0];

    let user = await User.findOne({ email });
    if (!user) {
      const isFirstAccount = (await User.estimatedDocumentCount()) === 0;
      user = new User({
        username: displayName,
        email,
        authProvider: "google",
        googleId,
        // Google proves the address, not that the person belongs in the CRM: a new account from
        // this door starts switched off like any other sign-up and an admin turns it on.
        emailVerified: false,
        isActive: isFirstAccount,
        ...(isFirstAccount ? { role: "admin" } : {}),
        workflowRoles: ["sales"],
      });
    } else {
      user.authProvider = user.authProvider || "google";
      user.googleId = user.googleId || googleId;
      user.emailVerified = true;
      if (!user.username && displayName) {
        user.username = displayName;
      }
    }

    await user.save();

    if ((user as any).isActive === false) {
      return res.status(403).json({
        message: "This account is turned off. Ask an admin to switch it back on.",
        code: "ACCOUNT_DISABLED",
      });
    }

    const token = generateToken(String(user._id));
    res.json({
      token,
      user: {
        _id: user._id,
        username: user.username,
        email: user.email,
        role: normalizeUserRole(user.role),
        demo: isDemoRole(user.role),
        workflowRoles: normalizeWorkflowRoles((user as any).workflowRoles, user.role),
        canViewAllAnalytics: Boolean((user as any).canViewAllAnalytics),
      },
    });
  } catch (error) {
    console.error("Google login error:", error);
    res.status(401).json({ message: "Google authentication failed" });
  }
});

// POST /api/users/verify-email
router.post("/verify-email", async (req: Request, res: Response) => {
  try {
    const { token } = req.body;
    if (!token) {
      return res.status(400).json({ message: "Verification token is required" });
    }

    const user = await User.findOne({
      emailVerificationToken: hashToken(String(token)),
      emailVerificationExpires: { $gt: new Date() },
    });
    if (!user) {
      return res.status(400).json({ message: "Invalid or expired verification token" });
    }

    user.emailVerified = true;
    user.emailVerificationToken = undefined;
    user.emailVerificationExpires = undefined;
    await user.save();

    res.json({ message: "Email verified successfully" });
  } catch (error) {
    console.error("Verify email error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

// POST /api/users/resend-verification
router.post("/resend-verification", async (req: Request, res: Response) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ message: "Email is required" });
    }

    const user = await User.findOne({ email: String(email).toLowerCase().trim() });
    if (!user || user.authProvider !== "local" || user.emailVerified) {
      return res.json({ message: "If account exists, a verification email was sent" });
    }

    const verificationToken = createRawToken();
    user.emailVerificationToken = hashToken(verificationToken);
    user.emailVerificationExpires = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await user.save();

    const emailPayload = buildEmailVerificationEmail({
      username: user.username,
      token: verificationToken,
    });
    const sendResult = await trySendEmailWithFallback({
      to: user.email,
      subject: emailPayload.subject,
      html: emailPayload.html,
      text: emailPayload.text,
      fallbackPath: "/verify-email",
      fallbackToken: verificationToken,
    });

    // Saying "sent" when the send failed left people waiting for a mail that was never accepted by
    // the provider. The account exists either way; the failure is reported so the person can ask an
    // admin instead of clicking resend again.
    if (!sendResult.delivered) {
      return res.status(200).json({
        message: "No verification email was sent. An admin can verify the account from the Users page.",
        code: "VERIFICATION_EMAIL_FAILED",
      });
    }

    res.json({ message: "If account exists, a verification email was sent" });
  } catch (error) {
    console.error("Resend verification error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

// POST /api/users/forgot-password
router.post("/forgot-password", forgotPasswordRateLimit, async (req: Request, res: Response) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ message: "Email is required" });
    }

    const user = await User.findOne({ email: String(email).toLowerCase().trim() });
    if (user?.authProvider === "google") {
      return res.status(200).json({
        message: "This email uses Google Sign-In. Reset your password from Google account recovery.",
        code: "USE_GOOGLE_ACCOUNT_RECOVERY",
        recoveryUrl: GOOGLE_ACCOUNT_RECOVERY_URL,
      });
    }

    if (user && user.authProvider === "local") {
      const resetToken = createRawToken();
      user.resetPasswordToken = hashToken(resetToken);
      user.resetPasswordExpires = new Date(Date.now() + 60 * 60 * 1000);
      await user.save();

      const emailPayload = buildPasswordResetEmail({
        username: user.username,
        token: resetToken,
      });
      const sendResult = await trySendEmailWithFallback({
        to: user.email,
        subject: emailPayload.subject,
        html: emailPayload.html,
        text: emailPayload.text,
        fallbackPath: "/reset-password",
        fallbackToken: resetToken,
      });
      // The same rule as verification: a mail the provider refused is a failure, not a quiet yes.
      if (!sendResult.delivered) {
        return res.status(200).json({
          message: "We could not send the reset email. Ask an admin to reset the password for this account.",
          code: "PASSWORD_RESET_EMAIL_FAILED",
        });
      }
    }

    res.json({ message: "If account exists, password reset instructions were sent" });
  } catch (error) {
    console.error("Forgot password error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

// POST /api/users/reset-password
router.post("/reset-password", resetPasswordRateLimit, async (req: Request, res: Response) => {
  try {
    const { token, password } = req.body;
    if (!token || !password) {
      return res.status(400).json({ message: "Token and password are required" });
    }
    if (String(password).length < 8) {
      return res.status(400).json({ message: "Password must be at least 8 characters" });
    }

    const user = await User.findOne({
      resetPasswordToken: hashToken(String(token)),
      resetPasswordExpires: { $gt: new Date() },
    });
    if (!user) {
      return res.status(400).json({ message: "Invalid or expired reset token" });
    }

    user.password = String(password);
    user.resetPasswordToken = undefined;
    user.resetPasswordExpires = undefined;
    user.emailVerified = true;
    await user.save();

    res.json({ message: "Password reset successful" });
  } catch (error) {
    console.error("Reset password error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

// PATCH /api/users/admin/:userId/analytics-access
/**
 * Hand an account a temporary password.
 *
 * Nobody can receive a reset mail, so an admin sets one and passes it on. Only the hash is stored;
 * the plain value exists in this response and nowhere else, which is why the page shows it once.
 */
router.post(
  "/admin/:userId/reset-password",
  authMiddleware,
  requireVerifiedEmail,
  requireGlobalAdmin,
  async (req: AuthRequest, res: Response) => {
    try {
      const user = await User.findById(req.params.userId).select(
        "_id username email role workflowRoles canViewAllAnalytics emailVerified isActive mustChangePassword createdAt updatedAt"
      );
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }
      if ((user as any).authProvider === "google") {
        return res.status(400).json({
          message: "This account signs in with Google. Reset it from Google account recovery, not here.",
          code: "GOOGLE_ACCOUNT",
        });
      }

      const temporaryPassword = createTemporaryPassword();
      user.password = temporaryPassword;
      (user as any).mustChangePassword = true;
      user.emailVerified = true;
      user.resetPasswordToken = undefined;
      user.resetPasswordExpires = undefined;
      await user.save();

      await writeAuditEvent({
        req,
        action: "user.password_reset_by_admin",
        message: `${String(req.user?.username || "An admin")} set a temporary password for ${user.email}`,
        category: "access",
        target: { id: user._id, type: "user", label: user.email },
        meta: { mustChangePassword: true },
      });

      res.json({
        message: "Temporary password set. It is shown once.",
        temporaryPassword,
        user: toAdminUserSummary(user),
      });
    } catch (error) {
      console.error("Admin password reset error:", error);
      res.status(500).json({ message: "Server error" });
    }
  }
);

/** Change your own password: the way out of a temporary one. */
router.patch(
  "/me/password",
  authMiddleware,
  async (req: AuthRequest, res: Response) => {
    try {
      const currentPassword = String(req.body?.currentPassword || "");
      const newPassword = String(req.body?.newPassword || "");
      if (!currentPassword || !newPassword) {
        return res.status(400).json({ message: "Current and new password are required" });
      }
      if (newPassword.length < 8) {
        return res.status(400).json({ message: "The new password must be at least 8 characters" });
      }
      if (newPassword === currentPassword) {
        return res.status(400).json({ message: "The new password must be different" });
      }

      const user = await User.findById(req.userId);
      if (!user) return res.status(404).json({ message: "User not found" });
      const matches = await user.comparePassword(currentPassword);
      if (!matches) {
        return res.status(400).json({ message: "The current password is not right", code: "WRONG_PASSWORD" });
      }

      user.password = newPassword;
      (user as any).mustChangePassword = false;
      await user.save();

      await writeAuditEvent({
        req,
        action: "user.password_changed",
        message: `${user.email} changed their own password`,
        category: "access",
        target: { id: user._id, type: "user", label: user.email },
      });

      res.json({ message: "Password updated" });
    } catch (error) {
      console.error("Change password error:", error);
      res.status(500).json({ message: "Server error" });
    }
  }
);

router.patch(
  "/admin/:userId/active",
  authMiddleware,
  requireVerifiedEmail,
  requireGlobalAdmin,
  async (req: AuthRequest, res: Response) => {
    try {
      const { isActive } = req.body ?? {};
      if (typeof isActive !== "boolean") {
        return res.status(400).json({ message: "`isActive` boolean is required" });
      }

      const user = await User.findById(req.params.userId).select(
        "_id username email role workflowRoles canViewAllAnalytics emailVerified isActive mustChangePassword createdAt updatedAt"
      );
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }
      if (!isActive && String(user._id) === String(req.userId)) {
        return res.status(400).json({ message: "You cannot turn off your own account" });
      }

      user.isActive = isActive;
      await user.save();
      await writeAuditEvent({
        req,
        action: isActive ? "user.account_enabled" : "user.account_disabled",
        message: `${String(req.user?.username || "An admin")} ${isActive ? "switched on" : "switched off"} the account ${user.email}`,
        category: "access",
        target: { id: user._id, type: "user", label: user.email },
        meta: { isActive },
      });

      res.json({ message: isActive ? "Account switched on" : "Account switched off", user: toAdminUserSummary(user) });
    } catch (error) {
      console.error("Update account state error:", error);
      res.status(500).json({ message: "Server error" });
    }
  }
);

router.patch(
  "/admin/:userId/analytics-access",
  authMiddleware,
  requireVerifiedEmail,
  requireGlobalAdmin,
  async (req: AuthRequest, res: Response) => {
    try {
      const { canViewAllAnalytics } = req.body ?? {};

      if (typeof canViewAllAnalytics !== "boolean") {
        return res.status(400).json({
          message: "`canViewAllAnalytics` boolean is required",
        });
      }

      const user = await User.findById(req.params.userId).select(
        "_id username email role workflowRoles canViewAllAnalytics emailVerified isActive mustChangePassword createdAt updatedAt"
      );
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }

      if (canViewAllAnalytics && normalizeUserRole(user.role) !== "admin") {
        return res.status(400).json({
          message: "Analytics access can only be enabled for users with admin role",
        });
      }

      user.canViewAllAnalytics = canViewAllAnalytics;
      await user.save();

      res.json({
        message: "Analytics access updated",
        user: toAdminUserSummary(user),
      });
    } catch (error) {
      console.error("Update analytics access error:", error);
      res.status(500).json({ message: "Server error" });
    }
  }
);

// GET /api/users/directory - Teammates to pick from (for example the accountant who verified a payment)
router.get(
  "/directory",
  authMiddleware,
  requireVerifiedEmail,
  async (_req: AuthRequest, res: Response) => {
    try {
      const users = await User.find({})
        .select("_id username email role workflowRoles")
        .sort({ username: 1 });
      res.json({ users });
    } catch (error) {
      console.error("List user directory error:", error);
      res.status(500).json({ message: "Server error" });
    }
  }
);

// GET /api/users/admin/users
router.get(
  "/admin/users",
  authMiddleware,
  requireVerifiedEmail,
  requireGlobalAdmin,
  async (_req: AuthRequest, res: Response) => {
    try {
      const users = await User.find({})
        .select("_id username email role workflowRoles canViewAllAnalytics emailVerified isActive mustChangePassword createdAt updatedAt")
        .sort({ createdAt: -1 });

      res.json({
        users: users.map((user) => toAdminUserSummary(user)),
      });
    } catch (error) {
      console.error("List admin users error:", error);
      res.status(500).json({ message: "Server error" });
    }
  }
);

// PATCH /api/users/admin/:userId/role
router.patch(
  "/admin/:userId/role",
  authMiddleware,
  requireVerifiedEmail,
  requireGlobalAdmin,
  async (req: AuthRequest, res: Response) => {
    try {
      const { role } = req.body ?? {};
      const normalizedRole = typeof role === "string" ? role.trim().toLowerCase() : "";

      if (!GLOBAL_USER_ROLES.includes(normalizedRole as (typeof GLOBAL_USER_ROLES)[number])) {
        return res.status(400).json({ message: 'Role must be "user" or "admin"' });
      }

      const user = await User.findById(req.params.userId).select(
        "_id username email role workflowRoles canViewAllAnalytics emailVerified isActive mustChangePassword createdAt updatedAt"
      );
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }

      const nextRole = normalizedRole as "user" | "admin";
      const currentRole = normalizeUserRole(user.role);

      if (currentRole === "admin" && nextRole !== "admin") {
        const adminCount = await User.countDocuments({ role: /^\s*admin\s*$/i });
        const isSelf = String(user._id) === String(req.userId);
        if (adminCount <= 1) {
          return res.status(400).json({ message: "Cannot demote the last global admin" });
        }
        // Optional stricter safeguard: prevent locking yourself out accidentally if you are managing access from UI.
        if (isSelf && adminCount <= 1) {
          return res.status(400).json({ message: "Cannot remove your own last global admin access" });
        }
      }

      user.role = nextRole;
      if (nextRole !== "admin") {
        user.canViewAllAnalytics = false;
      }
      await user.save();

      res.json({
        message: "Global role updated",
        user: toAdminUserSummary(user),
      });
    } catch (error) {
      console.error("Update global role error:", error);
      res.status(500).json({ message: "Server error" });
    }
  }
);

router.patch(
  "/admin/:userId/workflow-roles",
  authMiddleware,
  requireVerifiedEmail,
  requireGlobalAdmin,
  async (req: AuthRequest, res: Response) => {
    const input = req.body?.workflowRoles;
    if (!Array.isArray(input) || input.some((role: unknown) => typeof role !== "string" || !WORKFLOW_ROLES.includes(role as any))) {
      return res.status(400).json({ message: "workflowRoles must be a list of sales, operations, and/or accounting" });
    }
    const workflowRoles = [...new Set(input)] as Array<(typeof WORKFLOW_ROLES)[number]>;
    const user = await User.findById(req.params.userId).select("_id username email role workflowRoles canViewAllAnalytics emailVerified isActive mustChangePassword createdAt updatedAt");
    if (!user) return res.status(404).json({ message: "User not found" });
    user.workflowRoles = workflowRoles;
    await user.save();
    res.json({ message: "Workflow roles updated", user: toAdminUserSummary(user) });
  }
);

export default router;
