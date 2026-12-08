import { matchEmbeddings } from "../services/profileModel.js";
import Connection from "../models/Connection.js";
import { Router } from "express";
import User from "../models/User.js";
import { requireAuth } from "../middleware/auth.js";
import { serializeUser } from "../utils/serialize.js";
import { scoreMatches } from "../services/matching.js";
import { withConnectionStatus } from "../services/connections.js";

const router = Router();
router.use(requireAuth);

router.get("/", async (req, res) => {
  const me = await User.findById(req.user._id).lean();
  const others = await User.find({ _id: { $ne: me._id } }).lean();
  const links = await Connection.find({ status: "accepted", $or: [{ from: me._id }, { to: me._id }] }).select("from to").lean();
  const partners = new Set(links.map(link => String(link.from) === String(me._id) ? String(link.to) : String(link.from)));
  const model = await matchEmbeddings([me, ...others]);
  const scores = scoreMatches(me, others, partners, model.similarities);
  const ranked = others
    .map((u) => ({ ...serializeUser(u), ...scores.get(String(u._id)) }))
    .sort((a, b) => b.score - a.score);
  res.json({ model: model.name, matches: await withConnectionStatus(me._id, ranked) });
});

export default router;
