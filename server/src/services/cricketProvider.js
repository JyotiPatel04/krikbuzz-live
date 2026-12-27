import { env } from "../config/env.js";

const API_BASE_URL = "https://api.cricapi.com/v1";
const REQUEST_TIMEOUT_MS = 10000;

export class CricketProviderError extends Error {
  constructor(message, status = 503) {
    super(message);
    this.name = "CricketProviderError";
    this.status = status;
  }
}

export function cricketProviderStatus() {
  const provider = env.cricketProvider.trim().toLowerCase();
  return {
    provider: provider || null,
    configured: provider === "cricapi" && Boolean(env.cricketApiKey.trim()),
    pollIntervalMs: env.cricketPollIntervalMs
  };
}

export async function fetchProviderCurrentMatches() {
  const data = await fetchProviderData("currentMatches", { offset: 0 });
  if (!Array.isArray(data)) throw new CricketProviderError("CricketData returned an invalid matches response.");
  return data;
}

export async function fetchProviderMatchInfo(providerMatchId) {
  if (!providerMatchId) throw new CricketProviderError("A provider match ID is required.", 400);
  const data = await fetchProviderData("match_info", { offset: 0, id: providerMatchId });
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new CricketProviderError("CricketData returned invalid match details.");
  }
  return data;
}

export function normalizeProviderMatch(raw) {
  if (!raw || typeof raw.id !== "string" || !raw.id.trim()) return null;
  const teams = Array.isArray(raw.teams)
    ? raw.teams.filter((team) => typeof team === "string" && team.trim())
    : [];
  if (teams.length < 2) return null;

  const dateValue = raw.dateTimeGMT || raw.date || null;
  const matchDate = parseProviderDate(dateValue);
  const providerScores = normalizeScores(raw.score, teams);
  const providerStatus = typeof raw.status === "string" ? raw.status.trim() : "";
  const explicitWinner = typeof raw.matchWinner === "string" ? raw.matchWinner.trim() : "";
  const winnerName = explicitWinner || teams.find((team) =>
    providerStatus.toLowerCase().startsWith(`${team.toLowerCase()} won`)
  ) || "";
  const winnerIndex = teams.findIndex((team) => team.toLowerCase() === winnerName.toLowerCase());
  const winner = winnerIndex === 0 ? "teamA" : winnerIndex === 1 ? "teamB" :
    /\b(tied|draw|no result|abandoned)\b/i.test(providerStatus) ? "draw" : null;
  const isComplete = Boolean(winnerName) ||
    /\b(completed|won|tied|draw|no result|abandoned)\b/i.test(providerStatus);
  const hasLiveStatus = /\b(live|in progress|innings|stumps|day [1-5])\b/i.test(providerStatus);
  const hasScore = providerScores.length > 0;
  const status = isComplete ? "completed" : hasLiveStatus || hasScore ? "live" : "upcoming";
  const formatByType = { t20: "T20", odi: "ODI", test: "Test" };
  const format = formatByType[String(raw.matchType || "").toLowerCase()] || "Other";

  return {
    _id: `cricketdata:${raw.id}`,
    title: typeof raw.name === "string" && raw.name.trim() ? raw.name.trim() : `${teams[0]} vs ${teams[1]}`,
    teamA: teams[0],
    teamB: teams[1],
    status,
    format,
    category: "Tournament",
    venue: typeof raw.venue === "string" ? raw.venue.trim() : "",
    matchDate,
    result: isComplete ? providerStatus : "",
    winner,
    source: "provider",
    providerMatchId: raw.id,
    providerStatus,
    providerScores,
    providerLastSyncedAt: new Date(),
    currentInnings: Math.max(1, providerScores.length),
    cycle: 1
  };
}

export function parseProviderOvers(value) {
  const match = String(value ?? "").trim().match(/^(\d+)(?:\.(\d+))?$/);
  if (!match) return null;
  const completeOvers = Number(match[1]);
  const balls = Number(match[2] || 0);
  if (!Number.isSafeInteger(completeOvers) || balls > 5) return null;
  return completeOvers * 6 + balls;
}

function parseProviderDate(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  const dateText = value.trim();
  const iso = dateText.includes("T")
    ? /(?:Z|[+-]\d{2}:?\d{2})$/i.test(dateText) ? dateText : `${dateText}Z`
    : `${dateText}T00:00:00Z`;
  const milliseconds = Date.parse(iso);
  return Number.isFinite(milliseconds) ? new Date(milliseconds) : null;
}

async function fetchProviderData(endpoint, params) {
  const config = cricketProviderStatus();
  if (!config.configured) {
    throw new CricketProviderError("Configure CRICKET_DATA_PROVIDER=cricapi and CRICKET_API_KEY on the server.");
  }
  const url = new URL(`${API_BASE_URL}/${endpoint}`);
  url.searchParams.set("apikey", env.cricketApiKey.trim());
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, String(value));

  let response;
  try {
    response = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
  } catch {
    throw new CricketProviderError("CricketData could not be reached or timed out.");
  }
  if (!response.ok) {
    const status = response.status === 429 ? 429 : 503;
    throw new CricketProviderError(
      status === 429 ? "CricketData request limit reached." : `CricketData request failed (HTTP ${response.status}).`,
      status
    );
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new CricketProviderError("CricketData returned invalid JSON.");
  }
  if (payload?.status && payload.status !== "success") {
    throw new CricketProviderError("CricketData rejected the request. Check the provider account and API key.");
  }
  if (!Object.prototype.hasOwnProperty.call(payload || {}, "data")) {
    throw new CricketProviderError("CricketData response did not contain match data.");
  }
  return payload.data;
}

function normalizeScores(rawScores, teams) {
  if (!Array.isArray(rawScores)) return [];
  return rawScores.flatMap((score, index) => {
    const runs = Number(score?.r);
    const wickets = Number(score?.w);
    const legalBalls = parseProviderOvers(score?.o);
    if (!Number.isFinite(runs) || !Number.isFinite(wickets) || legalBalls === null) return [];
    const inningLabel = typeof score.inning === "string" ? score.inning : "";
    const team = teams.find((name) => inningLabel.toLowerCase().startsWith(name.toLowerCase())) || "";
    return [{
      innings: index + 1,
      team,
      inningLabel,
      runs,
      wickets,
      overs: `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`,
      legalBalls
    }];
  });
}
