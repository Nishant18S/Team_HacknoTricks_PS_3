import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { AuditLog } from "../models/index.js";

export const COOKIE = "gs_token";

export function signToken(user) {
  return jwt.sign({ sub: String(user._id ?? user.id), role: user.role, name: user.name, division: user.division },
    env.jwtSecret, { expiresIn: env.jwtExpires });
}

export function requireAuth(req, res, next) {
  const bearer = req.headers.authorization?.startsWith("Bearer ") ? req.headers.authorization.slice(7) : null;
  const token = req.cookies?.[COOKIE] ?? bearer;
  if (!token) return res.status(401).json({ error: "Not signed in" });
  try {
    req.user = jwt.verify(token, env.jwtSecret);
    return next();
  } catch {
    return res.status(401).json({ error: "Session expired, sign in again" });
  }
}

export const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.user?.role) ? next() : res.status(403).json({ error: "Not allowed for your role" });

/** Write an audit entry; never blocks or breaks the request. */
export function audit(req, action, target, meta) {
  AuditLog.create({ user: req.user?.sub, action, target, meta, ip: req.ip }).catch(() => {});
}
