import { afterEach, describe, expect, it, vi } from "vitest";
import { env } from "../../src/config/env.js";
import {
  fetchProviderCurrentMatches,
  normalizeProviderMatch,
  parseProviderOvers
} from "../../src/services/cricketProvider.js";

const originalProvider = env.cricketProvider;
const originalApiKey = env.cricketApiKey;
afterEach(() => {
  env.cricketProvider = originalProvider;
  env.cricketApiKey = originalApiKey;
  vi.restoreAllMocks();
});

describe("CricketData normalization", () => {
  it("normalizes provider innings totals without fabricating batter or ball data", () => {
    const match = normalizeProviderMatch({
      id: "provider-test-id",
      name: "Northern A vs Southern B",
      teams: ["Northern A", "Southern B"],
      matchType: "t20",
      status: "In Progress",
      dateTimeGMT: "2026-12-27T12:00:00",
      score: [
        { r: 42, w: 1, o: "6.3", inning: "Northern A Inning 1" }
      ]
    });

    expect(match).toMatchObject({
      _id: "cricketdata:provider-test-id",
      status: "live",
      format: "T20",
      source: "provider",
      providerScores: [{
        innings: 1, team: "Northern A", runs: 42, wickets: 1, legalBalls: 39, overs: "6.3"
      }]
    });
  });

  it("keeps an unstarted fixture scoreless and maps explicit match winners", () => {
    const upcoming = normalizeProviderMatch({
      id: "upcoming-test",
      name: "Northern A vs Southern B",
      teams: ["Northern A", "Southern B"],
      status: "Match not started",
      dateTimeGMT: "2026-12-28T12:00:00",
      score: []
    });
    const completed = normalizeProviderMatch({
      id: "completed-test",
      name: "Northern A vs Southern B",
      teams: ["Northern A", "Southern B"],
      status: "Northern A won by 12 runs",
      matchWinner: "Northern A",
      score: []
    });

    expect(upcoming.status).toBe("upcoming");
    expect(upcoming.providerScores).toEqual([]);
    expect(completed).toMatchObject({ status: "completed", winner: "teamA" });
    expect(normalizeProviderMatch({ id: "missing-teams" })).toBeNull();
  });

  it("converts cricket over notation to legal balls and rejects invalid notation", () => {
    expect(parseProviderOvers("46.3")).toBe(279);
    expect(parseProviderOvers("0.0")).toBe(0);
    expect(parseProviderOvers("8.6")).toBeNull();
    expect(parseProviderOvers("unknown")).toBeNull();
  });

  it("requests the documented currentMatches endpoint using server-only configuration", async () => {
    env.cricketProvider = "cricapi";
    env.cricketApiKey = "unit-test-key";
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(
      JSON.stringify({ status: "success", data: [{ id: "unit-match" }] }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    ));

    await expect(fetchProviderCurrentMatches()).resolves.toEqual([{ id: "unit-match" }]);
    const requestedUrl = new URL(fetch.mock.calls[0][0]);
    expect(requestedUrl.pathname).toBe("/v1/currentMatches");
    expect(requestedUrl.searchParams.get("offset")).toBe("0");
    expect(requestedUrl.searchParams.get("apikey")).toBe("unit-test-key");
  });
});
