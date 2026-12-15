import http from "node:http";
import { Server } from "socket.io";
import { connectDb } from "./config/db.js";
import { env } from "./config/env.js";
import { createApp } from "./app.js";
import { startMqttBridge } from "./services/mqttBridge.js";
import { ensureDemoUsers } from "../scripts/seed.js";

async function main() {
  await connectDb();
  if (env.useMemoryDb || process.env.SEED_ON_START === "true") await ensureDemoUsers();

  const app = createApp();
  const server = http.createServer(app);
  const io = new Server(server, { cors: { origin: env.clientOrigin, credentials: true } });
  io.on("connection", (s) => s.emit("hello", { ok: true }));

  startMqttBridge(io);
  server.listen(env.port, () => console.log(`[api] http://localhost:${env.port}/api/health`));
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
