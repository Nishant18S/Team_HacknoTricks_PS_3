import dotenv from "dotenv";

dotenv.config();

const required = (name, fallback) => {
  const v = process.env[name] ?? fallback;
  if (v === undefined || v === "") throw new Error(`Missing environment variable ${name} (see .env.example)`);
  return v;
};

export const env = {
  nodeEnv: process.env.NODE_ENV ?? "development",
  port: Number(process.env.PORT ?? 4000),
  mongoUri: required("MONGO_URI", "mongodb://127.0.0.1:27017/gridsentinel"),
  useMemoryDb: process.env.USE_MEMORY_DB === "true",
  jwtSecret: required("JWT_SECRET", process.env.NODE_ENV === "production" ? undefined : "dev-only-change-me"),
  jwtExpires: process.env.JWT_EXPIRES ?? "8h",
  mlUrl: process.env.ML_URL ?? "http://127.0.0.1:8000",
  mqttUrl: process.env.MQTT_URL ?? "mqtt://127.0.0.1:1883",
  mqttEnabled: process.env.MQTT_ENABLED !== "false",
  imbalanceAlertPct: Number(process.env.IMBALANCE_ALERT_PCT ?? 8),
  imbalanceAlertReadings: Number(process.env.IMBALANCE_ALERT_READINGS ?? 3),
  clientOrigin: process.env.CLIENT_ORIGIN ?? "http://localhost:5173",
};
