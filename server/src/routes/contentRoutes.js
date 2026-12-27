import { Router } from "express";
import Team from "../models/Team.js";
import Player from "../models/Player.js";

const router = Router();

router.get("/teams", async (req, res) => {
  const teams = await Team.find({}).sort({ ranking: 1, name: 1 }).lean();
  res.json({ teams });
});

router.get("/teams/:id", async (req, res) => {
  const team = await Team.findById(req.params.id).populate("players").lean();
  if (!team) return res.status(404).json({ error: "Team not found" });
  res.json({ team });
});

router.get("/players", async (req, res) => {
  const search = (req.query.search || "").trim();
  const filter = search ? { $text: { $search: search } } : {};
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(50, Math.max(1, Number(req.query.limit || 20)));
  const [players, total] = await Promise.all([
    Player.find(filter).populate("team", "name shortName logo").sort({ name: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    Player.countDocuments(filter)
  ]);
  res.json({ players, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

router.get("/players/:id", async (req, res) => {
  const player = await Player.findById(req.params.id).populate("team").lean();
  if (!player) return res.status(404).json({ error: "Player not found" });
  res.json({ player });
});

export default router;
