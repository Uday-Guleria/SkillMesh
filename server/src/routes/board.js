import { Router } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import Team from "../models/Team.js";
import { requireAuth } from "../middleware/auth.js";
import { HttpError, isObjectId } from "../utils/http.js";
import { rankListings } from "../services/matching.js";
import { notify } from "../services/notify.js";
import { emitToUser } from "../socket.js";

const router = Router();
router.use(requireAuth);
router.param("id", (_req, _res, next, id) => next(isObjectId(id) ? undefined : new HttpError(400, "Invalid team")));
const line = max => z.string().trim().min(1).max(max);
const listing = z.object({
  name: line(70), goal: line(400), kind: z.enum(["Project", "Hackathon"]),
  skills: z.array(line(40)).min(1).max(15).transform(tags =>
    [...new Map(tags.map(tag => [tag.toLowerCase(), tag])).values()]),
  deadline: z.string().datetime().refine(d => Date.parse(d) > Date.now(), "Choose a future deadline").optional(),
  location: line(90).optional(),
  url: z.string().max(500).url().regex(/^https:\/\//i).optional()
}).refine(v => v.kind !== "Hackathon" || (v.deadline && v.location), "Add the hackathon location and application deadline");

router.post("/", async (req, res) => {
  const { name, goal, ...fields } = listing.parse(req.body);
  const team = await Team.create({ name, goal, owner: req.user.id, members: [req.user.id],
    listing: { ...fields, open: true } });
  res.status(201).json({ id: team.id });
});

router.get("/", async (req, res) => {
  const teams = await Team.find({ "listing.kind": { $exists: true } })
    .sort({ createdAt: -1 }).populate("owner", "name")
    .populate("applications.applicant", "name role skills").lean();
  const ranks = rankListings(req.user, teams);
  const mine = id => String(id) === req.user.id;
  const items = teams.map((t, i) => {
    const owner = mine(t.owner?._id);
    const current = t.applications.find(a => mine(a.applicant?._id));
    const expired = !!t.listing.deadline && t.listing.deadline <= new Date();
    return { id: t._id, name: t.name, goal: t.goal, ...t.listing, ...ranks[i],
      owner, host: t.owner?.name, member: t.members.some(mine), count: t.members.length,
      expired, status: current?.status,
      applications: owner ? t.applications.filter(a => a.applicant && a.status === "pending")
        .map(a => ({ id: a._id, pitch: a.pitch, name: a.applicant.name,
          role: a.applicant.role, skills: a.applicant.skills })) : [] };
  });
  res.json({ items });
});

router.patch("/:id", async (req, res) => {
  const { open } = z.object({ open: z.boolean() }).parse(req.body);
  const team = await Team.findOneAndUpdate({ _id: req.params.id, owner: req.user.id,
    "listing.kind": { $exists: true } }, { $set: { "listing.open": open } });
  if (!team) throw new HttpError(403, "Only the listing owner can change recruitment");
  res.json({ open });
});

router.post("/:id/apply", async (req, res) => {
  const { pitch } = z.object({ pitch: line(500) }).parse(req.body);
  const applicant = req.user._id;
  const team = await Team.findOneAndUpdate({
    _id: req.params.id, "listing.open": true, members: { $ne: applicant },
    "applications.applicant": { $ne: applicant },
    $or: [{ "listing.deadline": null }, { "listing.deadline": { $gt: new Date() } }]
  }, { $push: { applications: { applicant, pitch, status: "pending" } } });
  if (!team) throw new HttpError(409, "Applications closed or you already joined or applied");
  await notify(team.owner, { type: "team", title: req.user.name + " applied to " + team.name, detail: pitch });
  res.status(201).json({ status: "pending" });
});

router.post("/:id/review", async (req, res) => {
  const { id, status } = z.object({ id: z.string().refine(isObjectId), status: z.enum(["accepted", "rejected"]) }).parse(req.body);
  const filter = { _id: req.params.id, owner: req.user.id,
    applications: { $elemMatch: { _id: id, status: "pending" } } };
  const team = await Team.findOne(filter);
  if (!team) throw new HttpError(404, "Pending application not found");
  const applicant = team.applications.id(id).applicant;
  const update = { $set: { "applications.$.status": status } };
  if (status === "accepted") update.$addToSet = { members: applicant };
  if (!(await Team.updateOne(filter, update)).modifiedCount) throw new HttpError(409, "Already reviewed");
  await notify(applicant, { type: "team", title: team.name + " application " + status,
    detail: status === "accepted" ? "Open My teams to start chatting." : "Explore other openings on the board." });
  res.json({ status });
});

const schema = new mongoose.Schema({
  team: mongoose.Schema.Types.ObjectId, sender: mongoose.Schema.Types.ObjectId, name: String, text: String
}, { timestamps: true });
schema.index({ team: 1, _id: -1 });
const Chat = mongoose.model("TeamMessage", schema);

router.use("/:id/chat", async (req, res, next) => {
  res.locals.team = await Team.findOne({ _id: req.params.id, members: req.user.id }).select("members");
  if (!res.locals.team) throw new HttpError(403, "Team members only");
  next();
});
router.get("/:id/chat", async (req, res) => {
  const filter = { team: req.params.id };
  if (req.query.before) filter._id = { $lt: z.string().refine(isObjectId).parse(req.query.before) };
  const messages = await Chat.find(filter).sort({ _id: -1 }).limit(51).lean();
  res.json({ messages: messages.slice(0, 50).reverse(), more: messages.length > 50 });
});
router.post("/:id/chat", async (req, res) => {
  const { text } = z.object({ text: line(2000) }).parse(req.body);
  const message = await Chat.create({ team: req.params.id, sender: req.user.id, name: req.user.name, text });
  for (const member of res.locals.team.members) emitToUser(member, "team:message", message);
  res.status(201).json({ message });
});
export default router;
