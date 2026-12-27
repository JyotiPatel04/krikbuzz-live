import dotenv from "dotenv";
import { dirname, resolve } from "path";
import { fileURLToPath } from "url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../../");
dotenv.config({ path: resolve(projectRoot, ".env") });

const isTest = process.env.NODE_ENV === "test";
const cricketPollIntervalMs = Number(process.env.CRICKET_POLL_INTERVAL_MS || 300000);
if (!process.env.JWT_SECRET && !isTest) {
  throw new Error("JWT_SECRET is required");
}
if (!process.env.MONGODB_URI && !isTest) {
  throw new Error("MONGODB_URI is required");
}
if (process.env.JWT_SECRET === "replace-with-a-long-random-secret") {
  throw new Error("JWT_SECRET must be replaced with a secure value");
}
if (!Number.isSafeInteger(cricketPollIntervalMs) || cricketPollIntervalMs < 60000) {
  throw new Error("CRICKET_POLL_INTERVAL_MS must be an integer of at least 60000");
}

export const env = {
  port: Number(process.env.PORT || 5000),
  mongoUri: process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/krikbuzz_live",
  jwtSecret: process.env.JWT_SECRET || "test-only-jwt-secret",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "7d",
  clientUrl: process.env.CLIENT_URL || "http://localhost:5173",
  simulatorInterval: Number(process.env.SIMULATOR_INTERVAL_MS || 3000),
  geminiApiKey: process.env.GEMINI_API_KEY || "",
  geminiModel: process.env.GEMINI_MODEL || "gemini-helium",
  cricketProvider: process.env.CRICKET_DATA_PROVIDER || "",
  cricketApiKey: process.env.CRICKET_API_KEY || "",
  cricketPollIntervalMs
};
