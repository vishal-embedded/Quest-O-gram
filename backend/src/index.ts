import cors from "cors";
import express from "express";
import helmet from "helmet";
import { config } from "./config.js";
import { pool } from "./db.js";
import { errorHandler } from "./middleware.js";
import authRouter from "./routes/auth.js";
import dashboardRouter from "./routes/dashboard.js";
import groupsRouter from "./routes/groups.js";
import questsRouter from "./routes/quests.js";

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || config.corsOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error(`Origin ${origin} not allowed by CORS policy.`));
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/health", async (_req, res) => {
    try {
      await pool.query("SELECT 1");
      res.json({ status: "ok", database: "connected" });
    } catch {
      res.status(503).json({ status: "degraded", database: "unreachable" });
    }
  });

  app.use("/api/auth", authRouter);
  app.use("/api/dashboard", dashboardRouter);
  app.use("/api/groups", groupsRouter);
  app.use("/api/groups/:groupId/quests", questsRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: "API route not found.", code: "NOT_FOUND" });
  });

  app.use(errorHandler);

  return app;
}

const isDirectRun =
  process.argv[1] &&
  (process.argv[1].endsWith("/index.ts") || process.argv[1].endsWith("/index.js"));

if (isDirectRun) {
  const app = createApp();
  app.listen(config.port, () => {
    console.log(`Quest-o-gram API listening on http://localhost:${config.port}`);
  });
}
