import { disconnectUser } from "../socket.js";
import { Router } from "express";
import { randomBytes, createHash } from "node:crypto";
import bcrypt from "bcryptjs";
import { z } from "zod";
import User from "../models/User.js";
import { HttpError } from "../utils/http.js";
import { requireAuth } from "../middleware/auth.js";
import { limitRequests } from "../middleware/limits.js";

const router = Router();
const emailSchema = z.string().trim().toLowerCase().email();
const codeSchema = z.string().trim().regex(/^[0-9a-f]{32}$/, "Enter the code from your email");
const digest = code => createHash("sha256").update(code).digest("hex");
const slow = limitRequests("account-mail", 8, 15 * 60_000);

async function issue(user, field) {
  if (!process.env.RESEND_API_KEY || !process.env.MAIL_FROM)
    throw new HttpError(503, "Email delivery is not configured");
  if (!user) return;
  const code = randomBytes(16).toString("hex");
  const hash = digest(code);
  await User.updateOne({ _id: user._id }, { [field]: { hash, expires: new Date(Date.now() + 900_000) } });
  try {
    const subject = field === "verification" ? "Verify your SkillMesh email" : "Reset your SkillMesh password";
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST", signal: AbortSignal.timeout(10000),
      headers: { Authorization: "Bearer " + process.env.RESEND_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.MAIL_FROM, to: user.email, subject,
        text: subject + ". Enter this code in SkillMesh within 15 minutes: " + code }),
    });
    if (!response.ok) throw new Error();
  } catch {
    await User.updateOne({ _id: user._id, [field + ".hash"]: hash }, { $unset: { [field]: 1 } });
    throw new HttpError(503, "Email delivery failed. Please try again later.");
  }
}
const valid = (field, code) => ({ [field + ".hash"]: digest(code), [field + ".expires"]: { $gt: new Date() } });
router.post("/verification/request", requireAuth, slow, async (req, res) => {
  if (!req.user.emailVerified) await issue(req.user, "verification");
  res.json({ ok: true });
});
router.post("/verification/confirm", requireAuth, async (req, res) => {
  const code = codeSchema.parse(req.body.code);
  const result = await User.updateOne({ _id: req.user._id, ...valid("verification", code) },
    { emailVerified: true, $unset: { verification: 1 } });
  if (!result.modifiedCount) throw new HttpError(400, "Invalid or expired code");
  res.json({ ok: true });
});
router.post("/recovery/request", slow, async (req, res) => {
  const email = emailSchema.parse(req.body.email);
  await issue(await User.findOne({ email, isDemo: false }), "recovery");
  res.json({ ok: true });
});
router.post("/recovery/confirm", async (req, res) => {
  const email = emailSchema.parse(req.body.email);
  const code = codeSchema.parse(req.body.code);
  const password = z.string().min(6).max(72).parse(req.body.password);
  const result = await User.findOneAndUpdate({ email, ...valid("recovery", code) },
    { passwordHash: await bcrypt.hash(password, 10), $unset: { recovery: 1 }, $inc: { sessionVersion: 1 } });
  if (!result) throw new HttpError(400, "Invalid or expired code");
  disconnectUser(String(result._id));
  res.json({ ok: true });
});
export default router;
