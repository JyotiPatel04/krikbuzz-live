import { describe, expect, it } from "vitest";
import {
  advanceBattingState,
  calculateInningsScorecard,
  determineMatchResult
} from "../../src/services/scoring.js";

const delivery = (overrides = {}) => ({
  seq: 1, innings: 1, over: 0, ball: 1, batter: "Batter A", nonStriker: "Batter B",
  strikerAfter: "Batter A", nonStrikerAfter: "Batter B", bowler: "Bowler A",
  runs: 0, extras: 0, totalRuns: 0, wicket: false, wicketType: null,
  isLegal: true, extrasType: "none", ...overrides
});

describe("innings scorecard", () => {
  it("counts batter balls, runs and bowler concessions correctly for extras", () => {
    const score = calculateInningsScorecard([
      delivery({ seq: 1, runs: 4, totalRuns: 4 }),
      delivery({ seq: 2, extrasType: "wide", extras: 1, totalRuns: 1, isLegal: false }),
      delivery({ seq: 3, extrasType: "no-ball", extras: 1, totalRuns: 1, isLegal: false }),
      delivery({ seq: 4, extrasType: "bye", extras: 2, totalRuns: 2 }),
      delivery({ seq: 5, extrasType: "leg-bye", extras: 1, totalRuns: 1 })
    ], { innings: 1, maxOvers: 20 });

    expect(score.totalRuns).toBe(9);
    expect(score.legalBalls).toBe(3);
    expect(score.batters[0]).toMatchObject({ runs: 4, balls: 4, fours: 1 });
    expect(score.bowlers[0]).toMatchObject({ runs: 6, legalBalls: 3 });
    expect(score.extrasByType).toEqual({ wides: 1, noBalls: 1, byes: 2, legByes: 1, other: 0 });
  });

  it("records cumulative fall of wickets and does not credit run-outs to the bowler", () => {
    const score = calculateInningsScorecard([
      delivery({ seq: 1, runs: 1, totalRuns: 1 }),
      delivery({
        seq: 2, ball: 2, batter: "Batter C", runs: 0, totalRuns: 0,
        wicket: true, wicketType: "run-out", dismissedBatter: "Batter C"
      })
    ], { innings: 1 });

    expect(score.wickets).toBe(1);
    expect(score.fallOfWickets).toEqual([{ wicket: 1, runs: 1, batter: "Batter C", over: "0.2" }]);
    expect(score.bowlers[0].wickets).toBe(0);
  });

  it("calculates chase requirements and innings completion", () => {
    const balls = Array.from({ length: 6 }, (_, index) =>
      delivery({ seq: index + 1, ball: index + 1, runs: 1, totalRuns: 1 })
    );
    const score = calculateInningsScorecard(balls, { innings: 1, maxOvers: 2, target: 10 });
    expect(score).toMatchObject({
      totalRuns: 6, runsRequired: 4, ballsRemaining: 6, requiredRunRate: 4,
      isComplete: false
    });
    const targetReached = calculateInningsScorecard([
      delivery({ seq: 1, runs: 4, totalRuns: 4 }),
      delivery({ seq: 2, ball: 2, runs: 6, totalRuns: 6 })
    ], { innings: 1, maxOvers: 20, target: 10 });
    expect(targetReached.isComplete).toBe(true);
  });

  it("tracks strike rotation, over changes, and incoming batters", () => {
    const lineup = ["A", "B", "C", "D"];
    expect(advanceBattingState({
      striker: "A", nonStriker: "B", battingLineup: lineup,
      runs: 1, extras: 0, extrasType: "none", wicket: false,
      wicketsBefore: 0, legalBallsBefore: 0, isLegal: true
    })).toMatchObject({ striker: "B", nonStriker: "A" });
    expect(advanceBattingState({
      striker: "A", nonStriker: "B", battingLineup: lineup,
      runs: 0, extras: 1, extrasType: "wide", wicket: false,
      wicketsBefore: 0, legalBallsBefore: 5, isLegal: false
    })).toMatchObject({ striker: "A", nonStriker: "B" });
    expect(advanceBattingState({
      striker: "A", nonStriker: "B", battingLineup: lineup,
      runs: 1, extras: 0, extrasType: "none", wicket: false,
      wicketsBefore: 0, legalBallsBefore: 5, isLegal: true
    })).toMatchObject({ striker: "A", nonStriker: "B" });
    expect(advanceBattingState({
      striker: "A", nonStriker: "B", battingLineup: lineup,
      runs: 0, extras: 0, extrasType: "none", wicket: true,
      wicketsBefore: 0, legalBallsBefore: 0, isLegal: true
    })).toMatchObject({ striker: "C", nonStriker: "B", dismissedBatter: "A" });
  });
});

describe("match result", () => {
  it("reports margin in runs or remaining wickets", () => {
    expect(determineMatchResult(150, 140, "A", "B")).toEqual({
      winner: "teamA", result: "A won by 10 runs"
    });
    expect(determineMatchResult(150, 151, "A", "B", 3)).toEqual({
      winner: "teamB", result: "B won by 7 wickets"
    });
    expect(determineMatchResult(150, 150, "A", "B")).toEqual({
      winner: "draw", result: "Match tied"
    });
  });
});
