import Ball from "../models/Ball.js";
import Match from "../models/Match.js";
import { calculateInningsScorecard } from "./scoring.js";

export async function calculateScoreboard(matchId) {
  const match = await Match.findById(matchId)
    .select("cycle currentInnings maxOvers target teamA teamB status source providerScores providerStatus providerLastSyncedAt")
    .lean();
  if (!match) return null;
  if (match.source === "provider") return providerScoreboard(match);

  const cycle = match.cycle || 1;
  const balls = await Ball.find({
    matchId,
    ...(cycle === 1 ? { $or: [{ cycle: 1 }, { cycle: { $exists: false } }] } : { cycle })
  }).sort({ seq: 1 }).lean();
  const inningsScorecards = [1, 2].map((innings) =>
    calculateInningsScorecard(balls, {
      innings,
      maxOvers: match.maxOvers || 20,
      target: innings === 2 ? match.target : null
    })
  );
  const innings = match.currentInnings || 1;
  const current = inningsScorecards[innings - 1] || inningsScorecards[0];

  return {
    ...current,
    innings,
    inningsScorecards,
    teamA: match.teamA,
    teamB: match.teamB,
    status: match.status,
    target: innings === 2 ? match.target : null
  };
}

function providerScoreboard(match) {
  const inningsScorecards = (match.providerScores || []).map((score) => ({
    innings: score.innings,
    team: score.team,
    totalRuns: score.runs,
    wickets: score.wickets,
    legalBalls: score.legalBalls,
    overs: score.overs,
    runRate: score.legalBalls ? Number((score.runs / (score.legalBalls / 6)).toFixed(2)) : 0,
    batters: [],
    bowlers: [],
    extras: null,
    extrasByType: null,
    fallOfWickets: [],
    partnerships: [],
    currentBatsmen: [],
    currentBowler: "",
    recent: [],
    target: null,
    runsRequired: null,
    ballsRemaining: null,
    requiredRunRate: null,
    isComplete: match.status === "completed",
    scoreSource: "provider"
  }));
  const current = inningsScorecards[inningsScorecards.length - 1] || null;

  return {
    innings: current?.innings || match.currentInnings || 1,
    totalRuns: current?.totalRuns ?? null,
    wickets: current?.wickets ?? null,
    legalBalls: current?.legalBalls ?? null,
    overs: current?.overs ?? null,
    runRate: current?.runRate ?? null,
    batters: [],
    bowlers: [],
    extras: null,
    extrasByType: null,
    fallOfWickets: [],
    partnerships: [],
    currentBatsmen: [],
    currentBowler: "",
    recent: [],
    target: null,
    runsRequired: null,
    ballsRemaining: null,
    requiredRunRate: null,
    hasScore: Boolean(current),
    source: "provider",
    providerStatus: match.providerStatus,
    providerLastSyncedAt: match.providerLastSyncedAt,
    inningsScorecards,
    teamA: match.teamA,
    teamB: match.teamB,
    status: match.status
  };
}
