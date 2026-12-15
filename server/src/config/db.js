import mongoose from "mongoose";
import { env } from "./env.js";

let memoryServer;

export async function connectDb() {
  let uri = env.mongoUri;
  if (env.useMemoryDb) {
    // Handy when MongoDB is not installed: data lives in RAM and is lost on restart.
    const { MongoMemoryServer } = await import("mongodb-memory-server");
    memoryServer = await MongoMemoryServer.create();
    uri = memoryServer.getUri("gridsentinel");
    console.log("[db] using in-memory MongoDB (data is lost when the server stops)");
  }
  mongoose.set("strictQuery", true);
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  } catch (err) {
    console.error(`[db] cannot connect to MongoDB at ${uri}.\n` +
      "     Start it with `docker compose up -d mongo`, install MongoDB Community, " +
      "or run `npm run dev:memory`.");
    throw err;
  }
  console.log(`[db] connected ${mongoose.connection.host}/${mongoose.connection.name}`);
}

export async function disconnectDb() {
  await mongoose.disconnect();
  if (memoryServer) await memoryServer.stop();
}
