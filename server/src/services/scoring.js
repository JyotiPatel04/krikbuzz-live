import { formatOvers } from "../utils/cricketRules.js";

const bowlerCreditedDismissals = new Set([
  "bowled", "caught", "caught-and-bowled", "lbw", "stumped", "hit-wicket"
]);

export function calculateInningsScorecard(balls, {
  innings,
  maxOvers = 20,
  target = null
} = {}) {
  const deliveries = balls.filter((ball) => ball.innings === innings).sort((a, b) => a.seq - b.seq);
  const batting = new Map();
  const bowling = new Map();
  const fallOfWickets = [];
  const partnerships = [];
  const extrasByType = { wides: 0, noBalls: 0, byes: 0, legByes: 0, other: 0 };
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let partnership = null;

  const ensureBatter = (name) => {
    if (!name) return null;
    if (!batting.has(name)) batting.set(name, { name, runs: 0, balls: 0, fours: 0, sixes: 0, dismissed: false, dismissal: "" });
    return batting.get(name);
  };
  const beginPartnership = (ball) => ({
    batters: [...new Set([ball.batter, ball.nonStriker].filter(Boolean))],
    runs: 0,
    legalBalls: 0
  });

  for (const ball of deliveries) {
    const batter = ensureBatter(ball.batter);
    ensureBatter(ball.nonStriker);
    if (!partnership) partnership = beginPartnership(ball);

    runs += ball.totalRuns;
    legalBalls += ball.isLegal ? 1 : 0;
    partnership.runs += ball.totalRuns;
    partnership.legalBalls += ball.isLegal ? 1 : 0;

    if (batter) {
      if (ball.extrasType !== "wide") batter.balls += 1;
      if (ball.extrasType !== "wide") batter.runs += ball.runs;
      if (ball.extrasType !== "wide" && ball.runs === 4) batter.fours += 1;
      if (ball.extrasType !== "wide" && ball.runs === 6) batter.sixes += 1;
    }

    const extras = ball.extras || 0;
    if (ball.extrasType === "wide") extrasByType.wides += extras;
    else if (ball.extrasType === "no-ball") extrasByType.noBalls += extras;
    else if (ball.extrasType === "bye") extrasByType.byes += extras;
    else if (ball.extrasType === "leg-bye") extrasByType.legByes += extras;
    else extrasByType.other += extras;

    const bowler = ball.bowler
      ? bowling.get(ball.bowler) || { name: ball.bowler, runs: 0, wickets: 0, legalBalls: 0 }
      : null;
    if (bowler) {
      if (!["bye", "leg-bye"].includes(ball.extrasType)) bowler.runs += ball.totalRuns;
      if (ball.isLegal) bowler.legalBalls += 1;
      if (ball.wicket && ball.extrasType !== "no-ball" && bowlerCreditedDismissals.has(ball.wicketType)) {
        bowler.wickets += 1;
      }
      bowling.set(ball.bowler, bowler);
    }

    if (ball.wicket) {
      wickets += 1;
      const dismissedName = ball.dismissedBatter || ball.batter;
      const dismissed = ensureBatter(dismissedName);
      if (dismissed) {
        dismissed.dismissed = true;
        dismissed.dismissal = ball.wicketType || "out";
      }
      fallOfWickets.push({
        wicket: wickets,
        runs,
        batter: dismissedName,
        over: `${ball.over}.${ball.ball}`
      });
      partnerships.push({ ...partnership, wicket: wickets });
      partnership = null;
    }
  }

  const battingScorecard = [...batting.values()].map((item) => ({
    ...item,
    strikeRate: item.balls ? Number(((item.runs * 100) / item.balls).toFixed(2)) : 0
  }));
  const bowlingScorecard = [...bowling.values()].map((item) => ({
    ...item,
    overs: formatOvers(item.legalBalls),
    economy: item.legalBalls ? Number((item.runs / (item.legalBalls / 6)).toFixed(2)) : 0
  }));
  const extras = Object.values(extrasByType).reduce((sum, value) => sum + value, 0);
  const inningsLimitBalls = maxOvers * 6;
  const runsRequired = target === null ? null : Math.max(0, target - runs);
  const ballsRemaining = target === null ? null : Math.max(0, inningsLimitBalls - legalBalls);
  const lastDelivery = deliveries[deliveries.length - 1];

  return {
    innings,
    totalRuns: runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: legalBalls ? Number((runs / (legalBalls / 6)).toFixed(2)) : 0,
    batters: battingScorecard,
    bowlers: bowlingScorecard,
    extras,
    extrasByType,
    fallOfWickets,
    partnerships: partnership && (partnership.runs || partnership.legalBalls)
      ? [...partnerships, { ...partnership, wicket: null }]
      : partnerships,
    currentBatsmen: lastDelivery
      ? [...new Set([lastDelivery.strikerAfter, lastDelivery.nonStrikerAfter].filter(Boolean))]
      : [],
    currentBowler: lastDelivery?.bowler || "",
    recent: deliveries.slice(-6).reverse(),
    target,
    runsRequired,
    ballsRemaining,
    requiredRunRate: target !== null && ballsRemaining > 0
      ? Number((runsRequired / (ballsRemaining / 6)).toFixed(2))
      : null,
    isComplete: wickets >= 10 || legalBalls >= inningsLimitBalls ||
      (target !== null && runs >= target)
  };
}

export function determineMatchResult(teamAScore, teamBScore, teamA, teamB, teamBWicketsLost = 0) {
  if (teamAScore === teamBScore) return { winner: "draw", result: "Match tied" };
  if (teamBScore > teamAScore) {
    const wicketsRemaining = Math.max(0, 10 - teamBWicketsLost);
    return {
      winner: "teamB",
      result: `${teamB} won by ${wicketsRemaining} wickets`
    };
  }
  return { winner: "teamA", result: `${teamA} won by ${teamAScore - teamBScore} runs` };
}

export function advanceBattingState({
  striker,
  nonStriker,
  battingLineup,
  runs,
  extras,
  extrasType,
  wicket,
  wicketsBefore,
  legalBallsBefore,
  isLegal
}) {
  const completedRuns = runs +
    (extrasType === "wide" ? Math.max(0, extras - 1) :
      extrasType === "no-ball" ? 0 :
        ["bye", "leg-bye"].includes(extrasType) ? extras : 0);
  if (completedRuns % 2 === 1) [striker, nonStriker] = [nonStriker, striker];

  let dismissedBatter = "";
  if (wicket) {
    dismissedBatter = striker;
    striker = battingLineup[2 + wicketsBefore] || "Tailender";
  }
  if (isLegal && (legalBallsBefore + 1) % 6 === 0) {
    [striker, nonStriker] = [nonStriker, striker];
  }
  return { striker, nonStriker, dismissedBatter };
}
