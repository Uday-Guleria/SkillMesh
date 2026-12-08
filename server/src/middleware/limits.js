import mongoose from "mongoose";
import { createHash } from "node:crypto";

const Bucket = mongoose.model("RequestBucket", new mongoose.Schema({
  _id: String, count: Number, expires: { type: Date, expires: 0 },
}));

export const limitRequests = (scope, limit, windowMs) => async (req, res, next) => {
  const window = Math.floor(Date.now() / windowMs);
  const key = createHash("sha256").update([scope, req.ip, window].join("/")).digest("hex");
  const expires = new Date((window + 1) * windowMs);
  const bucket = await Bucket.findByIdAndUpdate(key, {
    $inc: { count: 1 }, $setOnInsert: { expires },
  }, { upsert: true, new: true });
  if (bucket.count <= limit) return next();
  res.set("Retry-After", String(Math.max(1, Math.ceil((expires - Date.now()) / 1000))));
  res.status(429).json({ error: "Too many requests. Please try again later." });
};
