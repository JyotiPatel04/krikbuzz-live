import Ball from "../models/Ball.js";
import Prediction from "../models/Prediction.js";
import User from "../models/User.js";
import Match from "../models/Match.js";
import { bucketForRuns } from "../utils/cricketRules.js";

export async function settleCompletedOvers(matchId, hub) {
  const match = await Match.findById(matchId).lean();
  if (!match) return 0;
  const cycle = match.cycle || 1;
  const predictions = await Prediction.find({
    matchId,
    cycle,
    settled: false
  }).lean();
  let settledCount = 0;

  for (const prediction of predictions) {
    if (prediction.type === "winner") {
      if (match.status !== "completed" || !match.winner) continue;
      const points = prediction.bucket === match.winner ? 10 : 0;
      const result = await Prediction.updateOne(
        { _id: prediction._id, settled: false },
        { $set: { settled: true, points } }
      );
      settledCount += result.modifiedCount;
      continue;
    }

    const overBalls = await Ball.find({
      matchId,
      ...(cycle === 1 ? { $or: [{ cycle: 1 }, { cycle: { $exists: false } }] } : { cycle }),
      innings: prediction.innings,
      over: prediction.over
    }).sort({ seq: 1 }).lean();
    const legalBalls = overBalls.reduce((total, ball) => total + Number(ball.isLegal), 0);
    const inningsEnded = match.status === "completed" || match.currentInnings > prediction.innings;
    if (legalBalls < 6 && !inningsEnded) continue;

    const points = overBalls.length
      ? scoreOverPrediction(prediction.bucket, overBalls)
      : null;
    const result = await Prediction.updateOne(
      { _id: prediction._id, settled: false },
      { $set: { settled: true, points } }
    );
    settledCount += result.modifiedCount;
  }

  if (hub && settledCount > 0) {
    const rows = await Prediction.aggregate([
      { $match: { matchId, settled: true, points: { $ne: null } } },
      { $group: {
        _id: "$userId",
        totalPoints: { $sum: "$points" },
        correctPredictions: { $sum: { $cond: [{ $eq: ["$points", 10] }, 1, 0] } },
        totalPredictions: { $sum: 1 }
      } },
      { $sort: { totalPoints: -1, correctPredictions: -1 } }
    ]);
    const users = await User.find({ _id: { $in: rows.map((row) => row._id) } }).select("name").lean();
    const names = new Map(users.map((user) => [user._id.toString(), user.name]));
    hub.publish(matchId, {
      type: "leaderboard_update",
      leaderboard: rows.map((row, index) => ({
        rank: index + 1,
        username: names.get(row._id.toString()) || "Fan",
        totalPoints: row.totalPoints,
        correctPredictions: row.correctPredictions,
        totalPredictions: row.totalPredictions
      }))
    });
  }
  return settledCount;
}

function scoreOverPrediction(bucket, balls) {
  const runs = balls.reduce((total, ball) => total + ball.totalRuns, 0);
  const actual = bucketForRuns(runs);
  if (bucket === actual) return 10;
  if (bucketsAdjacent(bucket, actual)) return 3;
  return 0;
}

function bucketsAdjacent(a, b) {
  return (a === "0-5" && b === "6-10") ||
    (a === "6-10" && (b === "0-5" || b === "11+")) ||
    (a === "11+" && b === "6-10");
}
