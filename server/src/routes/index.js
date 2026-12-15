import bcrypt from "bcryptjs";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import mongoose from "mongoose";
import { z } from "zod";
import { env } from "../config/env.js";
import { COOKIE, audit, requireAuth, requireRole, signToken } from "../middleware/auth.js";
import { HttpError, asyncH, validate } from "../middleware/errors.js";
import { Alert, Inspection, Plan, ROLES, Telemetry, User } from "../models/index.js";
import { ml } from "../services/mlClient.js";
import { getNodes, sendCommand } from "../services/mqttBridge.js";

const r = Router();
const month = z.string().regex(/^\d{4}-\d{2}$/, "use YYYY-MM");

// ---------------- health ----------------
r.get("/health", asyncH(async (_req, res) => {
  const mlHealth = await ml("/health").catch((e) => ({ status: "down", detail: e.message }));
  res.json({ api: "ok", db: ["down", "ok", "connecting", "disconnecting"][mongoose.connection.readyState] ?? "unknown", ml: mlHealth });
}));

// ---------------- auth ----------------
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false });

r.post("/auth/login", loginLimiter,
  validate(z.object({ email: z.string().email(), password: z.string().min(1) })),
  asyncH(async (req, res) => {
    const user = await User.findOne({ email: req.body.email.toLowerCase() });
    if (!user || !(await bcrypt.compare(req.body.password, user.passwordHash))) throw new HttpError(401, "Wrong email or password");
    res.cookie(COOKIE, signToken(user), { httpOnly: true, sameSite: "lax", secure: env.nodeEnv === "production", maxAge: 8 * 3600 * 1000 });
    req.user = { sub: String(user._id) };
    audit(req, "login", user.email);
    res.json({ user: user.toSafe() });
  }));

r.post("/auth/logout", (_req, res) => { res.clearCookie(COOKIE); res.json({ ok: true }); });

r.get("/auth/me", requireAuth, (req, res) =>
  res.json({ user: { id: req.user.sub, name: req.user.name, role: req.user.role, division: req.user.division } }));

r.post("/users", requireAuth, requireRole("admin"),
  validate(z.object({ name: z.string().min(2), email: z.string().email(), password: z.string().min(8),
    role: z.enum(ROLES), division: z.string().default("ALL") })),
  asyncH(async (req, res) => {
    const { password, ...rest } = req.body;
    const user = await User.create({ ...rest, passwordHash: await bcrypt.hash(password, 10) });
    audit(req, "create_user", user.email, { role: user.role });
    res.status(201).json({ user: user.toSafe() });
  }));

// Everything below needs a signed-in user
r.use(requireAuth);

// ---------------- analytics (proxied to the ML service) ----------------
r.get("/months", asyncH(async (_req, res) => res.json(await ml("/months"))));
r.get("/metrics", requireRole("manager", "admin"), asyncH(async (_req, res) => res.json(await ml("/metrics"))));
r.get("/summary", asyncH(async (req, res) => res.json(await ml("/summary", { query: { month: req.query.month } }))));
r.get("/feeders", asyncH(async (req, res) =>
  res.json(await ml("/feeders", { query: { month: req.query.month, limit: req.query.limit } }))));
r.get("/feeders/:id", asyncH(async (req, res) => res.json(await ml(`/feeders/${encodeURIComponent(req.params.id)}`))));
r.get("/areas", asyncH(async (req, res) => {
  audit(req, "view_area_scores", req.query.month ?? "latest");
  res.json(await ml("/areas", { query: { month: req.query.month, limit: req.query.limit } }));
}));
r.get("/areas/:id", asyncH(async (req, res) => {
  const [detail, inspections] = await Promise.all([
    ml(`/areas/${encodeURIComponent(req.params.id)}`, { query: { month: req.query.month } }),
    Inspection.find({ area_id: req.params.id }).sort({ createdAt: -1 }).limit(20).lean(),
  ]);
  res.json({ ...detail, inspections });
}));

// ---------------- plans ----------------
const planInput = z.object({
  month: month.optional(), budget: z.coerce.number().int().min(1).max(5000),
  cost_per_inspection: z.coerce.number().min(0).default(1500),
  realisation_rate: z.coerce.number().min(0).max(1).default(0.6),
  max_consecutive: z.coerce.number().int().min(0).max(12).default(2),
  save: z.boolean().default(false),
});

r.post("/plans", validate(planInput), asyncH(async (req, res) => {
  const { save, ...params } = req.body;
  const result = await ml("/plan", { method: "POST", body: params });
  if (!save) return res.json(result);
  if (!["manager", "admin"].includes(req.user.role)) throw new HttpError(403, "Only managers can save plans");
  const health = await ml("/health").catch(() => ({}));
  const plan = await Plan.create({
    month: result.month, budget: params.budget, costPerInspection: params.cost_per_inspection,
    realisationRate: params.realisation_rate, maxConsecutive: params.max_consecutive,
    summary: result.summary, items: result.items, createdBy: req.user.sub, modelVersion: health.model_version,
  });
  audit(req, "save_plan", String(plan._id), { month: plan.month, visits: plan.items.length });
  res.status(201).json(plan);
}));

r.get("/plans", asyncH(async (_req, res) =>
  res.json(await Plan.find().sort({ createdAt: -1 }).limit(50).select("-items").lean())));

r.get("/plans/:id", asyncH(async (req, res) => {
  const plan = await Plan.findById(req.params.id).lean();
  if (!plan) throw new HttpError(404, "Plan not found");
  res.json(plan);
}));

r.patch("/plans/:id/items/:areaId",
  validate(z.object({ status: z.enum(["pending", "assigned", "done", "skipped"]), assignedTo: z.string().optional() })),
  asyncH(async (req, res) => {
    const plan = await Plan.findOneAndUpdate(
      { _id: req.params.id, "items.area_id": req.params.areaId },
      { $set: { "items.$.status": req.body.status, "items.$.assignedTo": req.body.assignedTo } }, { new: true }).lean();
    if (!plan) throw new HttpError(404, "Plan or area not found");
    audit(req, "update_plan_item", `${req.params.id}/${req.params.areaId}`, req.body);
    res.json(plan);
  }));

// ---------------- inspections (feedback loop) ----------------
r.post("/inspections",
  validate(z.object({ area_id: z.string().min(1), month, found: z.boolean(),
    assessmentAmount: z.coerce.number().min(0).default(0), notes: z.string().max(1000).optional(),
    plan: z.string().optional() })),
  asyncH(async (req, res) => {
    const doc = await Inspection.create({ ...req.body, recordedBy: req.user.sub });
    if (req.body.plan && mongoose.isValidObjectId(req.body.plan)) {
      await Plan.updateOne({ _id: req.body.plan, "items.area_id": req.body.area_id }, { $set: { "items.$.status": "done" } });
    }
    audit(req, "record_inspection", req.body.area_id, { found: req.body.found });
    res.status(201).json(doc);
  }));

r.get("/inspections", asyncH(async (req, res) => {
  const q = req.query.area_id ? { area_id: String(req.query.area_id) } : {};
  res.json(await Inspection.find(q).sort({ createdAt: -1 }).limit(200).lean());
}));

// ---------------- IoT ----------------
r.get("/iot/telemetry", asyncH(async (req, res) => {
  const q = req.query.node ? { node: String(req.query.node) } : {};
  const limit = Math.min(Number(req.query.limit ?? 120), 2000);
  const rows = await Telemetry.find(q).sort({ $natural: -1 }).limit(limit).lean();
  res.json(rows.reverse());
}));
r.get("/iot/alerts", asyncH(async (_req, res) => res.json(await Alert.find().sort({ createdAt: -1 }).limit(50).lean())));
r.patch("/iot/alerts/:id/ack", asyncH(async (req, res) => {
  const a = await Alert.findByIdAndUpdate(req.params.id,
    { acknowledged: true, acknowledgedBy: req.user.sub, acknowledgedAt: new Date() }, { new: true }).lean();
  if (!a) throw new HttpError(404, "Alert not found");
  try { sendCommand(a.node, "ack"); } catch { /* node offline: the alert is still acknowledged */ }
  audit(req, "ack_alert", req.params.id, { node: a.node });
  res.json(a);
}));

// Live state of every ESP32 node (online, isolated, alert, last reading)
r.get("/iot/nodes", (_req, res) => res.json(getNodes()));

// Officer commands to a node. Isolating or restoring the hook line is a manager decision.
r.post("/iot/nodes/:id/cmd", validate(z.object({ cmd: z.enum(["isolate", "restore", "ack", "ping"]) })), (req, res) => {
  const { cmd } = req.body;
  if (["isolate", "restore"].includes(cmd) && !["manager", "admin"].includes(req.user.role)) {
    throw new HttpError(403, "Only a manager can isolate or restore a line");
  }
  const sent = sendCommand(req.params.id, cmd);
  audit(req, "iot_cmd", req.params.id, { cmd });
  res.json(sent);
});

export default r;
