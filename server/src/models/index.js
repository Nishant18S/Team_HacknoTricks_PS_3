import mongoose from "mongoose";

const { Schema, model } = mongoose;

export const ROLES = ["officer", "manager", "admin"];

const UserSchema = new Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ROLES, default: "officer" },
  division: { type: String, default: "ALL" },
}, { timestamps: true });
UserSchema.methods.toSafe = function toSafe() {
  return { id: this._id, name: this.name, email: this.email, role: this.role, division: this.division };
};
export const User = model("User", UserSchema);

const PlanItemSchema = new Schema({
  rank: Number, area_id: String, p_hit: Number,
  amount_p10: Number, amount_p50: Number, amount_p90: Number,
  expected_value: Number, priority: Number,
  reasons: [{ feature: String, label: String, value: Number, impact: Number, _id: false }],
  status: { type: String, enum: ["pending", "assigned", "done", "skipped"], default: "pending" },
  assignedTo: String,
}, { _id: false });

export const Plan = model("Plan", new Schema({
  month: { type: String, required: true, index: true },
  budget: Number, costPerInspection: Number, realisationRate: Number, maxConsecutive: Number,
  summary: Schema.Types.Mixed,
  items: [PlanItemSchema],
  createdBy: { type: Schema.Types.ObjectId, ref: "User" },
  modelVersion: String,
}, { timestamps: true }));

export const Inspection = model("Inspection", new Schema({
  area_id: { type: String, required: true, index: true },
  month: { type: String, required: true },
  plan: { type: Schema.Types.ObjectId, ref: "Plan" },
  found: { type: Boolean, required: true },
  assessmentAmount: { type: Number, default: 0 },
  notes: { type: String, maxlength: 1000 },
  recordedBy: { type: Schema.Types.ObjectId, ref: "User" },
}, { timestamps: true }));

export const Telemetry = model("Telemetry", new Schema({
  node: { type: String, index: true },
  ts: { type: Date, index: true },
  p_dt_w: Number,
  p_meters_w: [Number],
  imbalance_pct: Number,
  e_dt_wh: Number,
  isolated: Boolean,
}, { timestamps: false, capped: { size: 20 * 1024 * 1024, max: 100000 } }));

export const Alert = model("Alert", new Schema({
  node: String,
  type: { type: String, default: "energy_imbalance" },
  imbalance_pct: Number,
  message: String,
  acknowledged: { type: Boolean, default: false },
  acknowledgedBy: { type: Schema.Types.ObjectId, ref: "User" },
  acknowledgedAt: Date,
}, { timestamps: true }));

export const AuditLog = model("AuditLog", new Schema({
  user: { type: Schema.Types.ObjectId, ref: "User" },
  action: String,
  target: String,
  meta: Schema.Types.Mixed,
  ip: String,
}, { timestamps: true }));
