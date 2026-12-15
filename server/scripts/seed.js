/**
 * Create the demo users (only if they do not exist).
 *   npm run seed
 * Change these passwords before showing the app to anyone outside the team.
 */
import bcrypt from "bcryptjs";
import { pathToFileURL } from "node:url";
import { User } from "../src/models/index.js";

export const DEMO_USERS = [
  { name: "Admin", email: "admin@gridsentinel.local", password: process.env.SEED_ADMIN_PASSWORD ?? "Admin@123", role: "admin" },
  { name: "Loss Manager", email: "manager@gridsentinel.local", password: process.env.SEED_MANAGER_PASSWORD ?? "Manager@123", role: "manager" },
  { name: "Field Officer", email: "officer@gridsentinel.local", password: process.env.SEED_OFFICER_PASSWORD ?? "Officer@123", role: "officer" },
];

export async function ensureDemoUsers() {
  for (const u of DEMO_USERS) {
    if (await User.exists({ email: u.email })) continue;
    await User.create({ name: u.name, email: u.email, role: u.role, passwordHash: await bcrypt.hash(u.password, 10) });
    console.log(`[seed] created ${u.role}: ${u.email} / ${u.password}`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { connectDb, disconnectDb } = await import("../src/config/db.js");
  await connectDb();
  await ensureDemoUsers();
  await disconnectDb();
  console.log("[seed] done");
}
