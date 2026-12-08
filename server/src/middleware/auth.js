import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import User from "../models/User.js";
import { HttpError } from "../utils/http.js";

export const signToken = (userId, version = 0) => jwt.sign({ sub: String(userId), version }, env.JWT_SECRET, { expiresIn: "7d" });

export async function authenticatedUser(token) {
  let claims;
  try { claims = jwt.verify(token, env.JWT_SECRET); }
  catch { throw new HttpError(401, "Session expired, please sign in again"); }
  const user = await User.findById(claims.sub);
  if (!user || (claims.version || 0) !== user.sessionVersion) throw new HttpError(401, "Please sign in again");
  return user;
}

export async function requireAuth(req, _res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) throw new HttpError(401, "Please sign in");
  req.user = await authenticatedUser(token);
  next();
}
