import { Router } from "express";
import { z } from "zod";
import { authenticate, requireAdmin } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import Match from "../models/Match.js";
import Team from "../models/Team.js";
import Player from "../models/Player.js";
import User from "../models/User.js";
import Prediction from "../models/Prediction.js";
import ChatMessage from "../models/ChatMessage.js";
import { startDemoSimulator, stopDemoSimulator } from "../simulator/demoSimulator.js";
import { settleCompletedOvers } from "../services/predictionService.js";
import { syncProviderMatches } from "../services/providerSyncService.js";

const router = Router();
router.use(authenticate, requireAdmin);

const matchSchema = z.object({
  title: z.string().trim().min(3),
  teamA: z.string().trim().min(2),
  teamB: z.string().trim().min(2),
  status: z.enum(["upcoming", "live", "completed"]).default("upcoming"),
  format: z.enum(["T20", "ODI", "Test", "Domestic", "International", "Other"]).default("T20"),
  category: z.enum(["International", "Domestic", "Tournament"]).default("International"),
  tournament: z.string().trim().max(100).optional(),
  venue: z.string().trim().max(160).optional(),
  matchDate: z.string().datetime().optional(),
  toss: z.string().max(160).optional(),
  result: z.string().max(240).optional(),
  winner: z.enum(["teamA", "teamB", "draw"]).nullable().optional()
});
const matchCreateSchema = matchSchema.superRefine((match, context) => {
  if (match.status === "completed" && !match.winner) {
    context.addIssue({ code: "custom", path: ["winner"], message: "Select the completed match winner" });
  }
});
const matchUpdateSchema = matchSchema.partial().superRefine((match, context) => {
  if (match.status === "completed" && !match.winner) {
    context.addIssue({ code: "custom", path: ["winner"], message: "Select the completed match winner" });
  }
});

router.get("/stats", async (req, res) => {
  const [users, matches, teams, players, predictions, chatMessages] = await Promise.all([
    User.countDocuments(), Match.countDocuments(), Team.countDocuments(), Player.countDocuments(),
    Prediction.countDocuments(), ChatMessage.countDocuments()
  ]);
  res.json({ stats: { users, matches, teams, players, predictions, chatMessages } });
});

router.post("/provider/sync", async (req, res) => {
  try {
    const result = await syncProviderMatches(req.app.locals.hub);
    res.json({ status: "synced", ...result });
  } catch (error) {
    res.status(error.status || 503).json({ error: error.message });
  }
});

router.post("/matches", validate(matchCreateSchema), async (req, res) => {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const match = await Match.create({
    _id: id,
    ...req.body,
    ...(req.body.matchDate ? { matchDate: new Date(req.body.matchDate) } : {}),
    result: req.body.result || resultForWinner(req.body.winner, req.body.teamA, req.body.teamB),
    source: "provider"
  });
  res.status(201).json({ match });
});

router.patch("/matches/:id", validate(matchUpdateSchema), async (req, res) => {
  const existing = await Match.findById(req.params.id).select("teamA teamB").lean();
  if (!existing) return res.status(404).json({ error: "Match not found" });
  const update = {
    ...req.body,
    ...(req.body.matchDate ? { matchDate: new Date(req.body.matchDate) } : {})
  };
  if (req.body.status && req.body.status !== "completed") {
    update.winner = null;
    update.result = "";
  } else if (req.body.winner && !req.body.result) {
    update.result = resultForWinner(req.body.winner, existing.teamA, existing.teamB);
  }
  const match = await Match.findByIdAndUpdate(req.params.id, {
    $set: update
  }, { new: true, runValidators: true });
  if (!match) return res.status(404).json({ error: "Match not found" });
  if (match.status === "completed" && match.winner) {
    await settleCompletedOvers(match._id, req.app.locals.hub);
  }
  res.json({ match });
});

function resultForWinner(winner, teamA, teamB) {
  if (winner === "teamA") return `${teamA} won`;
  if (winner === "teamB") return `${teamB} won`;
  if (winner === "draw") return "Match tied";
  return "";
}

router.post("/demo/start", (req, res) => {
  startDemoSimulator({ hub: req.app.locals.hub });
  res.json({ status: "running" });
});
router.post("/demo/stop", (req, res) => {
  stopDemoSimulator();
  res.json({ status: "stopped" });
});

router.get("/users", async (req, res) => {
  const users = await User.find({}).select("-passwordHash").sort({ createdAt: -1 }).lean();
  res.json({ users });
});
router.patch("/users/:id", validate(z.object({ role: z.enum(["fan", "admin"]) })), async (req, res) => {
  const user = await User.findByIdAndUpdate(req.params.id, { $set: { role: req.body.role } }, { new: true, runValidators: true }).select("-passwordHash");
  if (!user) return res.status(404).json({ error: "User not found" });
  res.json({ user });
});

router.post("/teams", validate(z.object({
  name: z.string().trim().min(2), shortName: z.string().trim().min(1).max(10),
  logo: z.string().url().optional().or(z.literal("")), country: z.string().trim().min(2),
  ranking: z.number().int().nullable().optional()
})), async (req, res) => {
  const team = await Team.create(req.body);
  res.status(201).json({ team });
});

router.post("/players", validate(z.object({
  name: z.string().trim().min(2), image: z.string().url().optional().or(z.literal("")),
  country: z.string().trim().min(2), role: z.enum(["Batter", "Bowler", "All-rounder", "Wicket-keeper"]),
  battingStyle: z.string().optional(), bowlingStyle: z.string().optional(), team: z.string().optional()
})), async (req, res) => {
  const player = await Player.create(req.body);
  res.status(201).json({ player });
});

router.get("/chat", async (req, res) => {
  const messages = await ChatMessage.find({}).sort({ createdAt: -1 }).limit(200).lean();
  res.json({ messages });
});
router.delete("/chat/:id", async (req, res) => {
  await ChatMessage.findByIdAndDelete(req.params.id);
  res.json({ status: "deleted" });
});

export default router;
