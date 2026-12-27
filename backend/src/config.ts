import dotenv from "dotenv";

dotenv.config();

function parseCorsOrigins(raw: string | undefined, appUrl: string): string[] {
  const defaults = [appUrl, "http://localhost:5173", "http://127.0.0.1:5173"];
  if (!raw) return Array.from(new Set(defaults));
  return Array.from(
    new Set(
      raw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    )
  );
}

const nodeEnv = process.env.NODE_ENV ?? "development";
const isProd = nodeEnv === "production";
const appUrl = (process.env.APP_URL ?? "http://localhost:5173").replace(/\/+$/, "");

const jwtSecret =
  process.env.JWT_SECRET ??
  (isProd ? "" : "questogram-local-dev-secret-change-in-production-2026");

if (isProd && jwtSecret.length < 32) {
  throw new Error("JWT_SECRET must be set and at least 32 characters in production.");
}

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL must be configured.");
}

export const config = {
  port: Number(process.env.PORT ?? 4000),
  nodeEnv,
  isProd,
  appUrl,
  corsOrigins: parseCorsOrigins(process.env.CORS_ORIGINS, appUrl),
  databaseUrl: process.env.DATABASE_URL,
  databaseSsl: process.env.DATABASE_SSL === "true",
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? "7d",
  resendApiKey: process.env.RESEND_API_KEY?.trim() || null,
  emailFrom: process.env.EMAIL_FROM ?? "Quest-o-gram <noreply@questogram.app>",
};
