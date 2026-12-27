import { Router } from "express";
import Match from "../models/Match.js";
import Ball from "../models/Ball.js";
import Prediction from "../models/Prediction.js";
import ChatMessage from "../models/ChatMessage.js";
import User from "../models/User.js";
import { authenticate, requireAdmin } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { predictionSchema, chatSchema, askSchema } from "../validators/features.js";
import { calculateScoreboard } from "../services/scoreboardService.js";
import { generateNextBall } from "../simulator/demoSimulator.js";
import { moderateText, askQuestion } from "../services/aiService.js";
import { settleCompletedOvers } from "../services/predictionService.js";

const router = Router();
const chatWindows = new Map();

router.get("/", async (req, res) => {
  const filter = {};
  if (["live", "upcoming", "completed"].includes(req.query.status)) filter.status = req.query.status;
  if (["T20", "ODI", "Test", "Domestic", "International", "Other"].includes(req.query.format)) filter.format = req.query.format;
  if (["International", "Domestic", "Tournament"].includes(req.query.category)) filter.category = req.query.category;
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(50, Math.max(1, Number(req.query.limit || 20)));
  const [matches, total] = await Promise.all([
    Match.find(filter).sort({ matchDate: -1, updatedAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Match.countDocuments(filter)
  ]);
  res.json({ matches, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

router.get("/:id", async (req, res) => {
  const match = await Match.findById(req.params.id).lean();
  if (!match) return res.status(404).json({ error: "Match not found" });
  const scoreboard = await calculateScoreboard(match._id);
  res.json({ match, scoreboard });
});

router.get("/:id/scorecard", async (req, res) => {
  const scoreboard = await calculateScoreboard(req.params.id);
  if (!scoreboard) return res.status(404).json({ error: "Match not found" });
  res.json({ innings: scoreboard.inningsScorecards });
});

router.get("/:id/balls", async (req, res) => {
  if (req.query.recent !== undefined) {
    const recent = Number(req.query.recent);
    if (!Number.isInteger(recent) || recent < 1 || recent > 100) {
      return res.status(400).json({ error: "Invalid recent delivery limit" });
    }
    const balls = await Ball.find({ matchId: req.params.id }).sort({ seq: -1 }).limit(recent).lean();
    return res.json({ balls: balls.reverse() });
  }
  const since = Number(req.query.since || 0);
  if (!Number.isInteger(since) || since < 0) return res.status(400).json({ error: "Invalid since sequence" });
  const balls = await Ball.find({ matchId: req.params.id, seq: { $gt: since } }).sort({ seq: 1 }).limit(500).lean();
  res.json({ balls });
});

router.get("/:id/chat", async (req, res) => {
  const messages = await ChatMessage.find({ matchId: req.params.id }).sort({ createdAt: -1 }).limit(100).lean();
  res.json({ messages: messages.reverse() });
});

router.post("/:id/predictions", authenticate, validate(predictionSchema), async (req, res) => {
  const match = await Match.findById(req.params.id);
  if (!match) return res.status(404).json({ error: "Match not found" });
  if (req.body.type === "winner") {
    if (match.status !== "upcoming" || (match.matchDate && match.matchDate <= new Date())) {
      return res.status(409).json({ error: "Winner predictions close at match start" });
    }
    try {
      const prediction = await Prediction.create({
        userId: req.user._id, matchId: match._id, type: "winner", bucket: req.body.bucket, cycle: match.cycle || 1
      });
      return res.status(201).json(prediction);
    } catch (error) {
      if (error.code === 11000) return res.status(409).json({ error: "You already predicted this match" });
      throw error;
    }
  }
  if (match.status !== "live") return res.status(409).json({ error: "Over predictions are available only during a live match" });
  if (match.source === "provider") {
    return res.status(409).json({ error: "Over predictions require delivery-level data from the configured provider." });
  }
  if (!req.body.innings || req.body.over === undefined) return res.status(400).json({ error: "Over and innings are required" });
  const cycle = match.cycle || 1;
  const latest = await Ball.findOne({
    matchId: match._id,
    innings: match.currentInnings,
    ...(cycle === 1 ? { $or: [{ cycle: 1 }, { cycle: { $exists: false } }] } : { cycle })
  }).sort({ seq: -1 }).lean();
  const currentOver = latest?.over ?? -1;
  if (req.body.innings !== match.currentInnings) return res.status(400).json({ error: "Prediction innings is not active" });
  if (req.body.over <= currentOver) return res.status(409).json({ error: "Prediction window is locked" });
  if (req.body.over !== currentOver + 1) return res.status(400).json({ error: "Predictions are only accepted for the next over" });
  if (match.lockedInnings === req.body.innings && match.lockedOver === req.body.over) {
    return res.status(409).json({ error: "Prediction window is locked" });
  }
  try {
    const prediction = await Prediction.create({
      userId: req.user._id, matchId: match._id, cycle, ...req.body
    });
    const [latestMatch, overStarted] = await Promise.all([
      Match.findById(match._id).select("cycle currentInnings status lockedInnings lockedOver").lean(),
      Ball.exists({
        matchId: match._id,
        ...(cycle === 1 ? { $or: [{ cycle: 1 }, { cycle: { $exists: false } }] } : { cycle }),
        innings: req.body.innings,
        over: req.body.over
      })
    ]);
    if (
      !latestMatch ||
      (latestMatch.cycle || 1) !== cycle ||
      latestMatch.currentInnings !== req.body.innings ||
      latestMatch.status !== "live" ||
      overStarted ||
      (latestMatch?.lockedInnings === req.body.innings && latestMatch.lockedOver === req.body.over)
    ) {
      await Prediction.deleteOne({ _id: prediction._id, userId: req.user._id });
      return res.status(409).json({ error: "Prediction window is locked" });
    }
    res.status(201).json(prediction);
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ error: "You already predicted this over" });
    throw error;
  }
});

router.get("/:id/leaderboard", async (req, res) => {
  const rows = await Prediction.aggregate([
    { $match: { matchId: req.params.id, settled: true, points: { $ne: null } } },
    { $group: {
      _id: "$userId", totalPoints: { $sum: { $ifNull: ["$points", 0] } },
      correctPredictions: { $sum: { $cond: [{ $eq: ["$points", 10] }, 1, 0] } },
      totalPredictions: { $sum: 1 }
    } },
    { $sort: { totalPoints: -1, correctPredictions: -1 } }
  ]);
  const users = await User.find({ _id: { $in: rows.map((row) => row._id) } }).select("name").lean();
  const names = new Map(users.map((user) => [user._id.toString(), user.name]));
  const leaderboard = rows.map((row, index) => ({
    rank: index + 1, username: names.get(row._id.toString()) || "Fan",
    totalPoints: row.totalPoints, correctPredictions: row.correctPredictions, totalPredictions: row.totalPredictions
  }));
  res.json({ leaderboard });
});

router.post("/:id/chat", authenticate, validate(chatSchema), async (req, res, next) => {
  const match = await Match.findById(req.params.id).select("_id").lean();
  if (!match) return res.status(404).json({ error: "Match not found" });
  const key = `${req.params.id}:${req.user._id}`;
  const now = Date.now();
  const timestamps = (chatWindows.get(key) || []).filter((time) => now - time < 10000);
  if (timestamps.length >= 5) return res.status(429).json({ error: "Rate limit exceeded. Try again shortly." });
  timestamps.push(now);
  chatWindows.set(key, timestamps);
  try {
    const moderation = await moderateText(req.body.text);
    if (!moderation.allowed) return res.status(422).json({ error: moderation.reason || "Message blocked by moderation" });
  } catch (error) {
    const status = error.status === 429 ? 429 : 503;
    return res.status(status).json({
      error: status === 429 ? "Chat moderation request limit reached. Try again shortly." : "Chat moderation is temporarily unavailable."
    });
  }
  const message = await ChatMessage.create({
    matchId: req.params.id, userId: req.user._id, senderName: req.user.name, text: req.body.text
  });
  req.app.locals.hub.publish(req.params.id, {
    type: "chat", id: message._id.toString(), senderName: message.senderName,
    text: message.text, timestamp: message.createdAt
  });
  res.status(201).json({ id: message._id, senderName: message.senderName, text: message.text, timestamp: message.createdAt });
});

router.post("/:id/ask", validate(askSchema), async (req, res) => {
  const match = await Match.findById(req.params.id).select("_id teamA teamB status result").lean();
  if (!match) return res.status(404).json({ error: "Match not found" });
  const scoreboard = await calculateScoreboard(req.params.id);
  const context = {
    matchId: req.params.id, teams: [match.teamA, match.teamB], status: match.status, result: match.result,
    score: scoreboard.totalRuns, wickets: scoreboard.wickets,
    overs: scoreboard.overs, runRate: scoreboard.runRate, innings: scoreboard.innings,
    target: scoreboard.target, runsRequired: scoreboard.runsRequired,
    batters: scoreboard.batters, bowlers: scoreboard.bowlers
  };
  const question = req.body.question.toLowerCase();
  let answer = null;
  if (/(top scorer|highest scorer|most runs)/.test(question)) {
    const top = [...scoreboard.batters].sort((a, b) => b.runs - a.runs)[0];
    answer = top ? `${top.name} is the top scorer with ${top.runs} runs.` : "I cannot determine that from the available match data.";
  } else if (/current score|score now|what is the score/.test(question)) {
    answer = scoreboard.totalRuns === null
      ? "The provider has not supplied a score snapshot for this match yet."
      : `The current score is ${scoreboard.totalRuns}/${scoreboard.wickets} in innings ${scoreboard.innings}.`;
  } else if (/wickets/.test(question)) {
    answer = `${scoreboard.wickets} wickets have fallen.`;
  } else if (/run rate/.test(question)) {
    answer = `The current run rate is ${scoreboard.runRate}.`;
  } else if (/how many overs|overs have/.test(question)) {
    answer = `${scoreboard.overs} overs have been completed.`;
  } else {
    const batterMatch = scoreboard.batters.find((batter) => question.includes(batter.name.toLowerCase()));
    if (batterMatch) answer = `${batterMatch.name} has scored ${batterMatch.runs} runs.`;
  }
  if (!answer) {
    try {
      answer = await askQuestion(req.body.question, context);
    } catch (error) {
      return res.status(error.status || 503).json({ error: error.message });
    }
  }
  res.json({ answer });
});

router.get("/:id/analysis", async (req, res) => {
  const match = await Match.findById(req.params.id).lean();
  if (!match) return res.status(404).json({ error: "Match not found" });
  const scoreboard = await calculateScoreboard(match._id);
  const topBatter = [...scoreboard.batters].sort((a, b) => b.runs - a.runs)[0] || null;
  const topBowler = [...scoreboard.bowlers].sort((a, b) => b.wickets - a.wickets)[0] || null;
  const context = {
    source: match.source === "provider" ? "CricketData provider snapshot" : "verified MongoDB match records",
    teams: [match.teamA, match.teamB],
    status: match.status,
    result: match.result,
    score: scoreboard.totalRuns,
    wickets: scoreboard.wickets,
    overs: scoreboard.overs,
    runRate: scoreboard.runRate,
    topBatter,
    topBowler
  };
  try {
    const analysis = await askQuestion(
      "Provide a short match analysis and explicitly distinguish prediction from confirmed facts.",
      context
    );
    res.json({ analysis, facts: context });
  } catch (error) {
    res.status(error.status || 503).json({ error: error.message });
  }
});

router.post("/:id/simulate", authenticate, requireAdmin, async (req, res) => {
  if (req.params.id !== "demo") return res.status(404).json({ error: "Simulator is available only for demo" });
  const ball = await generateNextBall(req.app.locals.hub);
  res.status(ball ? 201 : 202).json({ ball: ball ? ball : null, status: ball ? "created" : "simulator already locked" });
});

export default router;
