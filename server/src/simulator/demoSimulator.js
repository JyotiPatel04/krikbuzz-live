import crypto from "crypto";
import Match from "../models/Match.js";
import Ball from "../models/Ball.js";
import { env } from "../config/env.js";
import { fallbackBallCommentary, generateBallCommentaryBatch, generateInningsSummary } from "../services/aiService.js";
import { settleCompletedOvers } from "../services/predictionService.js";
import { calculateScoreboard } from "../services/scoreboardService.js";
import { advanceBattingState, calculateInningsScorecard, determineMatchResult } from "../services/scoring.js";
import { isLegalDelivery } from "../utils/cricketRules.js";

const DEMO_TEAMS = {
  teamA: "Krikbuzz XI",
  teamB: "Sample XI"
};
const LINEUPS = {
  [DEMO_TEAMS.teamA]: Array.from({ length: 11 }, (_, i) => `Krikbuzz XI batter ${i + 1}`),
  [DEMO_TEAMS.teamB]: Array.from({ length: 11 }, (_, i) => `Sample XI batter ${i + 1}`)
};
const BOWLING_LINEUPS = {
  [DEMO_TEAMS.teamA]: Array.from({ length: 5 }, (_, i) => `Krikbuzz XI bowler ${i + 1}`),
  [DEMO_TEAMS.teamB]: Array.from({ length: 5 }, (_, i) => `Sample XI bowler ${i + 1}`)
};

let timer = null;
let generationRunning = null;
let commentaryTimer = null;
let commentaryFlushRunning = false;
const commentaryQueue = [];
const commentaryBatchSize = 5;
const commentaryBatchIntervalMs = 15000;

export function startDemoSimulator({ hub } = {}) {
  if (timer) return;
  timer = setInterval(() => generateNextBall(hub).catch((error) => console.error("Simulator error:", error.message)), env.simulatorInterval);
  generateNextBall(hub).catch((error) => console.error("Simulator startup tick failed:", error.message));
}

export function stopDemoSimulator() {
  if (timer) clearInterval(timer);
  if (commentaryTimer) clearTimeout(commentaryTimer);
  timer = null;
  commentaryTimer = null;
}

export async function generateNextBall(hub) {
  if (generationRunning) return generationRunning;
  generationRunning = generateNextBallInternal(hub).finally(() => { generationRunning = null; });
  return generationRunning;
}

async function generateNextBallInternal(hub) {
  const lockId = crypto.randomUUID();
  const startedAt = new Date();
  let match = await Match.findOneAndUpdate(
    {
      _id: "demo",
      $and: [
        { $or: [{ nextSimulatorAt: { $lte: startedAt } }, { nextSimulatorAt: { $exists: false } }, { nextSimulatorAt: null }] },
        { $or: [{ "simulatorLock.expiresAt": { $lte: startedAt } }, { "simulatorLock.expiresAt": { $exists: false } }] }
      ]
    },
    {
      $set: {
        simulatorLock: { owner: lockId, expiresAt: new Date(startedAt.getTime() + 30000) },
        nextSimulatorAt: new Date(startedAt.getTime() + env.simulatorInterval)
      }
    },
    { new: true }
  );
  if (!match) return null;

  try {
    if (match.status === "completed") {
      const nextCycle = (match.cycle || 1) + 1;
      await Match.updateOne({ _id: "demo" }, { $set: {
        title: "DEMO · Krikbuzz XI vs Sample XI",
        teamA: DEMO_TEAMS.teamA,
        teamB: DEMO_TEAMS.teamB,
        status: "live",
        currentInnings: 1,
        lockedInnings: null,
        lockedOver: null,
        cycle: nextCycle,
        target: null,
        winner: null,
        result: "",
        playerOfTheMatch: "",
        inningsSummaries: [],
        currentBatsmen: [],
        currentBowler: "",
        partnership: { runs: 0, balls: 0 }
      } });
      match = await Match.findById("demo");
    } else {
      await Match.updateOne({ _id: "demo" }, { $set: {
        title: "DEMO · Krikbuzz XI vs Sample XI",
        teamA: DEMO_TEAMS.teamA,
        teamB: DEMO_TEAMS.teamB,
        status: "live",
        source: "demo"
      } });
      match.title = "DEMO · Krikbuzz XI vs Sample XI";
      match.teamA = DEMO_TEAMS.teamA;
      match.teamB = DEMO_TEAMS.teamB;
      match.status = "live";
    }

    const cycle = match.cycle || 1;
    const innings = match.currentInnings || 1;
    const priorBalls = await Ball.find({
      matchId: "demo",
      ...(cycle === 1 ? { $or: [{ cycle: 1 }, { cycle: { $exists: false } }] } : { cycle })
    }).sort({ seq: 1 }).lean();
    const inningsBalls = priorBalls.filter((ball) => ball.innings === innings);
    const scoreBefore = calculateInningsScorecard(inningsBalls, {
      innings,
      maxOvers: match.maxOvers || 20,
      target: innings === 2 ? match.target : null
    });

    if (scoreBefore.isComplete) {
      const transition = await endInnings(match, innings, scoreBefore, priorBalls, hub);
      if (transition.completed) {
        await releaseSimulatorLock(lockId);
        settleCompletedOvers("demo", hub).catch((error) => console.error("Prediction settlement error:", error.message));
        hub?.publish("demo", { type: "match_completed", result: transition.result });
        return null;
      }
      settleCompletedOvers("demo", hub).catch((error) => console.error("Prediction settlement error:", error.message));
      match = await Match.findById("demo");
      return null;
    }

    const latestPersistedBall = await Ball.findOne({ matchId: "demo" }).sort({ seq: -1 }).select("seq").lean();
    const nextSeq = (latestPersistedBall?.seq || 0) + 1;
    const over = Math.floor(scoreBefore.legalBalls / 6);
    const ballNumber = (scoreBefore.legalBalls % 6) + 1;
    const battingTeam = innings === 1 ? match.teamA : match.teamB;
    const bowlingTeam = innings === 1 ? match.teamB : match.teamA;
    const battingLineup = LINEUPS[battingTeam];
    const bowlingLineup = BOWLING_LINEUPS[bowlingTeam];
    const lastBall = inningsBalls[inningsBalls.length - 1];
    let striker = lastBall?.strikerAfter || battingLineup[0];
    let nonStriker = lastBall?.nonStrikerAfter || battingLineup[1];
    const outcome = randomOutcome();
    const extras = outcome.extra === "none" ? 0 : outcome.extraRuns;
    const totalRuns = outcome.runs + extras;
    const isLegal = isLegalDelivery(outcome.extra);
    const wicketsBefore = scoreBefore.wickets;
    const battingState = advanceBattingState({
      striker,
      nonStriker,
      battingLineup,
      runs: outcome.runs,
      extras,
      extrasType: outcome.extra,
      wicket: outcome.wicket,
      wicketsBefore,
      legalBallsBefore: scoreBefore.legalBalls,
      isLegal
    });
    striker = battingState.striker;
    nonStriker = battingState.nonStriker;
    const dismissedBatter = battingState.dismissedBatter;

    const bowler = bowlingLineup[over % bowlingLineup.length];
    const lockResult = await Match.updateOne(
      { _id: "demo", cycle, currentInnings: innings, status: "live" },
      { $set: { lockedInnings: innings, lockedOver: over } }
    );
    if (lockResult.matchedCount !== 1) throw new Error("Demo innings changed before delivery creation");
    const ball = await Ball.create({
      matchId: "demo",
      seq: nextSeq,
      cycle,
      innings,
      over,
      ball: ballNumber,
      batter: outcome.wicket ? dismissedBatter : lastBall?.strikerAfter || battingLineup[0],
      nonStriker: lastBall?.nonStrikerAfter || battingLineup[1],
      strikerAfter: striker,
      nonStrikerAfter: nonStriker,
      dismissedBatter,
      bowler,
      runs: outcome.runs,
      extras,
      totalRuns,
      wicket: outcome.wicket,
      wicketType: outcome.wicket ? outcome.wicketType : null,
      isLegal,
      extrasType: outcome.extra,
      commentary: fallbackBallCommentary({
        batter: outcome.wicket ? dismissedBatter : lastBall?.strikerAfter || battingLineup[0],
        bowler,
        runs: outcome.runs,
        wicket: outcome.wicket,
        wicketType: outcome.wicketType,
        extrasType: outcome.extra
      })
    });

    await Match.updateOne({ _id: "demo", cycle }, {
      $set: {
        currentBatsmen: [striker, nonStriker],
        currentBowler: bowler,
        partnership: {
          runs: outcome.wicket ? 0 : (match.partnership?.runs || 0) + totalRuns,
          balls: outcome.wicket ? 0 : (match.partnership?.balls || 0) + Number(isLegal)
        }
      }
    });
    const event = ballToEvent(ball);
    hub?.publish("demo", event);
    settleCompletedOvers("demo", hub).catch((error) => console.error("Prediction settlement error:", error.message));
    enqueueCommentary(ball, hub);

    const currentInningsBalls = [...inningsBalls, ball.toObject()];
    const scoreAfter = calculateInningsScorecard(currentInningsBalls, {
      innings,
      maxOvers: match.maxOvers || 20,
      target: innings === 2 ? match.target : null
    });
    if (scoreAfter.isComplete) {
      const transition = await endInnings(match, innings, scoreAfter, [...priorBalls, ball.toObject()], hub);
      if (transition.completed) {
        settleCompletedOvers("demo", hub).catch((error) => console.error("Prediction settlement error:", error.message));
        hub?.publish("demo", { type: "match_completed", result: transition.result });
      } else {
        settleCompletedOvers("demo", hub).catch((error) => console.error("Prediction settlement error:", error.message));
      }
    }
    return ball;
  } finally {
    await releaseSimulatorLock(lockId);
  }
}

async function endInnings(match, innings, scorecard, balls, hub) {
  const inningsBalls = balls.filter((ball) => ball.innings === innings);
  const overTotals = new Map();
  for (const delivery of inningsBalls) {
    overTotals.set(delivery.over, (overTotals.get(delivery.over) || 0) + delivery.totalRuns);
  }
  const highestOver = [...overTotals.entries()].sort((a, b) => b[1] - a[1])[0] || [0, 0];
  const topBatter = [...scorecard.batters].sort((a, b) => b.runs - a.runs)[0] || { name: "N/A", runs: 0 };
  const summary = await generateInningsSummary({
    topBatter,
    wickets: scorecard.wickets,
    highestOver: `Over ${highestOver[0]} with ${highestOver[1]} runs`
  });
  await Match.updateOne({ _id: "demo" }, {
    $push: { inningsSummaries: { innings, highlights: summary, createdAt: new Date() } }
  });
  hub?.publish("demo", { type: "innings_summary", innings, highlights: summary });

  if (innings === 1) {
    await Match.updateOne({ _id: "demo" }, {
      $set: {
        currentInnings: 2,
        target: scorecard.totalRuns + 1,
        currentBatsmen: [],
        currentBowler: "",
        partnership: { runs: 0, balls: 0 }
      }
    });
    return { completed: false };
  }

  const firstInnings = calculateInningsScorecard(balls, {
    innings: 1,
    maxOvers: match.maxOvers || 20
  });
  const result = determineMatchResult(
    firstInnings.totalRuns,
    scorecard.totalRuns,
    match.teamA,
    match.teamB,
    scorecard.wickets
  );
  const playerOfTheMatch = [...scorecard.batters, ...firstInnings.batters]
    .sort((a, b) => b.runs - a.runs)[0]?.name || "";
  await Match.updateOne({ _id: "demo" }, {
    $set: {
      status: "completed",
      winner: result.winner,
      result: result.result,
      playerOfTheMatch
    }
  });
  return { completed: true, result: result.result };
}

function enqueueCommentary(ball, hub) {
  if (!env.geminiApiKey) return;
  commentaryQueue.push({ ball: ball.toObject(), hub });
  if (!commentaryTimer && !commentaryFlushRunning) {
    commentaryTimer = setTimeout(flushCommentaryQueue, commentaryBatchIntervalMs);
  }
}

async function flushCommentaryQueue() {
  commentaryTimer = null;
  if (commentaryFlushRunning || commentaryQueue.length === 0) return;
  commentaryFlushRunning = true;
  const batch = commentaryQueue.splice(0, commentaryBatchSize);
  try {
    const results = await generateBallCommentaryBatch(batch.map((item) => item.ball));
    for (const result of results) {
      if (!result.generatedByAi) continue;
      const item = batch.find((entry) => entry.ball.seq === result.seq);
      if (!item) continue;
      await Ball.updateOne(
        { matchId: item.ball.matchId, seq: result.seq },
        { $set: { commentary: result.commentary } }
      );
      item.hub?.publish(item.ball.matchId, {
        type: "commentary_update", seq: result.seq, commentary: result.commentary
      });
    }
  } catch (error) {
    console.warn("Commentary batch processing failed:", error.message);
  } finally {
    commentaryFlushRunning = false;
    if (commentaryQueue.length && !commentaryTimer) {
      commentaryTimer = setTimeout(flushCommentaryQueue, commentaryBatchIntervalMs);
    }
  }
}

async function releaseSimulatorLock(owner) {
  await Match.updateOne(
    { _id: "demo", "simulatorLock.owner": owner },
    { $set: { "simulatorLock.expiresAt": new Date() }, $unset: { "simulatorLock.owner": 1 } }
  );
}

function randomOutcome() {
  const roll = Math.random();
  if (roll < 0.02) return { runs: 0, extra: "none", extraRuns: 0, wicket: true, wicketType: "bowled" };
  if (roll < 0.24) return { runs: 0, extra: "none", extraRuns: 0, wicket: false };
  if (roll < 0.52) return { runs: 1, extra: "none", extraRuns: 0, wicket: false };
  if (roll < 0.67) return { runs: 2, extra: "none", extraRuns: 0, wicket: false };
  if (roll < 0.82) return { runs: 4, extra: "none", extraRuns: 0, wicket: false };
  if (roll < 0.92) return { runs: 6, extra: "none", extraRuns: 0, wicket: false };
  if (roll < 0.96) return { runs: 0, extra: "wide", extraRuns: 1, wicket: false };
  if (roll < 0.985) return { runs: 1, extra: "no-ball", extraRuns: 1, wicket: false };
  return { runs: 0, extra: "bye", extraRuns: 1, wicket: false };
}

export function ballToEvent(ball) {
  return {
    type: "ball",
    seq: ball.seq,
    innings: ball.innings,
    over: ball.over,
    ball: ball.ball,
    batter: ball.batter,
    bowler: ball.bowler,
    runs: ball.runs,
    extras: ball.extras,
    extrasType: ball.extrasType,
    totalRuns: ball.totalRuns,
    wicket: ball.wicket,
    wicketType: ball.wicketType,
    isLegal: ball.isLegal,
    commentary: ball.commentary
  };
}
