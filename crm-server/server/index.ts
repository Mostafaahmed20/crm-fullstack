import "dotenv/config";
// Must load before the route modules: it teaches every router to forward async failures.
import "./lib/asyncRouter.js";
// Must load before the models compile: it puts the demo boundary on every collection.
import "./lib/demoScope.js";
import express from "express";
import cors from "cors";
import { createServer } from "http";
import path from "path";
import { fileURLToPath } from "url";
import type { CorsOptions } from "cors";
import mongoose from "mongoose";
import { connectDB } from "./db.js";
import { setupSocket, setSocketInstance } from "./socket.js";
import userRoutes from "./routes/users.js";
import boardRoutes from "./routes/boards.js";
import listRoutes from "./routes/lists.js";
import cardRoutes from "./routes/cards.js";
import notificationRoutes from "./routes/notifications.js";
import activityRoutes from "./routes/activity.js";
import debugRoutes from "./routes/debug.js";
import boardMessageRoutes from "./routes/boardMessages.js";
import healthRoutes from "./routes/health.js";
import customerRoutes from "./routes/customers.js";
import analyticsRoutes from "./routes/analytics.js";
import analyticsDashboardRoutes from "./routes/analyticsDashboard.js";
import adminTicketsRoutes from "./routes/adminTickets.js";
import adminReportsRoutes from "./routes/adminReports.js";
import auditRoutes from "./routes/audit.js";
import appSettingsRoutes from "./routes/appSettings.js";
import dailyOpsRoutes from "./routes/dailyOps.js";
import quotationRoutes from "./routes/quotations.js";
import travelServiceRoutes from "./modules/travel-services/travelServices.routes.js";
import supplierRoutes from "./routes/suppliers.js";
import orderRoutes from "./routes/orders.js";
import orderPhase2Routes from "./routes/orderPhase2.js";
import orderPhase3Routes from "./routes/orderPhase3.js";
import orderPhase4Routes from "./routes/orderPhase4.js";
import orderPhase5Routes from "./routes/orderPhase5.js";
import reservationRoutes from "./routes/reservations.js";
import { startDueDateReminderJob } from "./jobs/dueDateReminders.js";
import { startBookingOpsAutomationJob } from "./jobs/bookingOpsAutomation.js";
import { startSlaMonitorJob } from "./jobs/slaMonitor.js";
import { startHandoverReminderJob } from "./jobs/handoverReminders.js";
import { startDailyOpsGenerationJob } from "./jobs/dailyOpsGeneration.js";
import { startFollowUpReminderJob } from "./jobs/followUpReminders.js";
import { startBullMqJobs } from "./queues/startBullMqJobs.js";
import { env } from "./config/env.js";
import { isAllowedCorsOrigin } from "./lib/cors.js";
import { setBullMqError, setBullMqRuntime, setJobMode } from "./queues/runtime.js";
import { logger } from "./lib/logger.js";
import { UPLOADS_DIR } from "./lib/uploads.js";
import {
  apiErrorHandler,
  notFoundApiHandler,
  requestLogger,
} from "./middleware/requestLogging.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  await connectDB();
  const startTimerJobs = () => {
    startDueDateReminderJob();
    startBookingOpsAutomationJob();
    startSlaMonitorJob();
    startHandoverReminderJob();
    startDailyOpsGenerationJob();
    startFollowUpReminderJob();
    setBullMqRuntime(null);
    setJobMode("timer");
    logger.info("[Jobs] Timer mode active");
  };

  if (env.USE_BULLMQ_JOBS) {
    try {
      await startBullMqJobs();
      setBullMqError(null);
      setJobMode("bullmq");
      logger.info("[Jobs] BullMQ mode active");
    } catch (error: any) {
      const reason = String(error?.message || error || "BullMQ startup failed");
      setBullMqError(reason);
      setBullMqRuntime(null);
      logger.error(`[Jobs] BullMQ startup failed, falling back to timer jobs: ${reason}`);
      startTimerJobs();
    }
  } else {
    setBullMqError(null);
    startTimerJobs();
  }

  const app = express();
  const server = createServer(app);
  app.set("trust proxy", 1);
  app.use(requestLogger);

  // Setup Socket.IO
  const io = setupSocket(server);
  setSocketInstance(io);
  logger.info("Socket.IO initialized");

  // Middleware
  const corsOptions: CorsOptions = {
    origin(origin, callback) {
      if (!origin) {
        callback(null, true);
        return;
      }
      if (isAllowedCorsOrigin(origin, env.CORS_ORIGINS, !env.IS_PROD)) {
        callback(null, true);
        return;
      }
      // A foreign origin is a refusal, not a server fault: answer 403 instead of a 500.
      const refusal = new Error("CORS blocked") as Error & { status?: number; statusCode?: number };
      refusal.status = 403;
      refusal.statusCode = 403;
      callback(refusal);
    },
    credentials: true,
  };
  app.use(cors(corsOptions));
  app.use(express.json());

  // API Routes
  app.use("/api/health", healthRoutes);
  app.use("/api/users", userRoutes);
  app.use("/api/boards", boardRoutes);
  app.use("/api/boards/:boardId/lists", listRoutes);
  app.use("/api/boards/:boardId/lists/:listId/cards", cardRoutes);
  app.use("/api/boards/:boardId/activity", activityRoutes);
  app.use("/api/boards/:boardId/messages", boardMessageRoutes);
  app.use("/api/boards/:boardId/analytics", analyticsRoutes);
  app.use("/api/notifications", notificationRoutes);
  app.use("/api/customers", customerRoutes);
  app.use("/api/suppliers", supplierRoutes);
  app.use("/api/orders", orderRoutes);
  app.use("/api/orders", orderPhase2Routes);
  app.use("/api/orders", orderPhase3Routes);
  app.use("/api/orders", orderPhase4Routes);
  app.use("/api/orders", orderPhase5Routes);
  app.use("/api/reservations", reservationRoutes);
  app.use("/api/analytics", analyticsDashboardRoutes);
  app.use("/api/admin/tickets", adminTicketsRoutes);
  app.use("/api/admin/reports", adminReportsRoutes);
  app.use("/api/audit", auditRoutes);
  app.use("/api/settings", appSettingsRoutes);
  app.use("/api/daily-ops", dailyOpsRoutes);
  app.use("/api/boards/:boardId/requests", quotationRoutes);
  app.use("/api/boards/:boardId/requests", travelServiceRoutes);
  app.use("/api/debug", debugRoutes);
  app.use("/api", notFoundApiHandler);
  app.use(apiErrorHandler);

  // Serve uploaded files
  app.use(
    "/uploads",
    express.static(UPLOADS_DIR, { fallthrough: false })
  );

  // Serve static files in production
  const staticPath =
    process.env.NODE_ENV === "production"
      ? path.resolve(__dirname, "public")
      : path.resolve(__dirname, "..", "dist", "public");
  const indexHtmlPath = path.join(staticPath, "index.html");
  const hasFrontendBuild = process.env.NODE_ENV !== "production" || (await import("node:fs")).existsSync(indexHtmlPath);

  if (hasFrontendBuild) {
    app.use(express.static(staticPath));
  }

  // SPA fallback - serve index.html for all non-API routes
  app.get("*", (_req, res) => {
    if (!hasFrontendBuild) {
      return res.status(404).json({ message: "Not found" });
    }
    res.sendFile(indexHtmlPath);
  });

  const port = env.PORT;

  server.listen(port, () => {
    logger.info(`Server running on http://localhost:${port}`);
    logger.info(
      {
        mongodb: "connected",
        jobsMode: env.USE_BULLMQ_JOBS ? "bullmq" : "timer",
        emailEnabled: env.EMAIL_ENABLED,
      },
      "Backend dependencies status"
    );
  });
}

// A single bad request must never take the whole CRM down: an unhandled rejection used to end the
// process, so the browser saw "Failed to fetch" and everyone lost the app until it restarted.
// Errors are recorded instead, so they can be read back from the server_errors collection.
async function recordServerError(kind: string, error: unknown) {
  const err = error as any;
  logger.error({ err }, `[${kind}] ${String(err?.message || error || "")}`);
  try {
    const db = mongoose.connection.db;
    if (!db) return;
    await db.collection("server_errors").insertOne({
      kind,
      message: String(err?.message || error || ""),
      stack: String(err?.stack || ""),
      path: String(err?.path || ""),
      method: String(err?.method || ""),
      at: new Date(),
    });
  } catch {
    // Recording is best effort; it must never be the reason a request fails.
  }
}

process.on("unhandledRejection", (reason) => {
  void recordServerError("unhandledRejection", reason);
});

process.on("uncaughtException", (error) => {
  void recordServerError("uncaughtException", error);
});

startServer().catch((error) => {
  logger.fatal({ err: error }, "Failed to start server");
  process.exit(1);
});
