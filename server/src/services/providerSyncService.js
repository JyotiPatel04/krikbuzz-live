import Match from "../models/Match.js";
import { env } from "../config/env.js";
import {
  cricketProviderStatus,
  fetchProviderCurrentMatches,
  fetchProviderMatchInfo,
  normalizeProviderMatch
} from "./cricketProvider.js";
import { settleCompletedOvers } from "./predictionService.js";

let timer = null;
let syncInProgress = null;
let lastSuccessfulSyncAt = null;
let lastSyncError = "";

export function providerSyncStatus() {
  return {
    ...cricketProviderStatus(),
    lastSuccessfulSyncAt,
    lastError: lastSyncError || null
  };
}

export function startProviderSync(hub) {
  if (timer || !cricketProviderStatus().configured) return;
  const run = () => syncProviderMatches(hub)
    .catch((error) => console.error("CricketData sync failed:", error.message));
  run();
  timer = setInterval(run, env.cricketPollIntervalMs);
  timer.unref?.();
}

export function stopProviderSync() {
  if (timer) clearInterval(timer);
  timer = null;
}

export async function syncProviderMatches(hub) {
  if (syncInProgress) return syncInProgress;
  syncInProgress = syncProviderMatchesInternal(hub)
    .then((result) => {
      lastSuccessfulSyncAt = new Date();
      lastSyncError = "";
      return result;
    })
    .catch((error) => {
      lastSyncError = error.message;
      throw error;
    })
    .finally(() => { syncInProgress = null; });
  return syncInProgress;
}

async function syncProviderMatchesInternal(hub) {
  const config = cricketProviderStatus();
  if (!config.configured) {
    const error = new Error("Configure CRICKET_DATA_PROVIDER=cricapi and CRICKET_API_KEY on the server.");
    error.status = 503;
    throw error;
  }

  const providerMatches = await fetchProviderCurrentMatches();
  const seenIds = new Set();
  let synced = 0;
  for (const rawMatch of providerMatches) {
    const normalized = normalizeProviderMatch(rawMatch);
    if (!normalized) continue;
    seenIds.add(normalized.providerMatchId);
    if (await saveProviderMatch(normalized, hub)) synced += 1;
  }

  const previouslyLive = await Match.find({
    source: "provider",
    status: "live",
    providerMatchId: { $nin: [...seenIds] }
  }).select("providerMatchId").limit(20).lean();
  for (const staleMatch of previouslyLive) {
    try {
      const details = await fetchProviderMatchInfo(staleMatch.providerMatchId);
      const normalized = normalizeProviderMatch(details);
      if (!normalized) continue;
      if (await saveProviderMatch(normalized, hub)) synced += 1;
    } catch (error) {
      console.warn("CricketData match refresh failed:", error.message);
    }
  }
  return { received: providerMatches.length, synced };
}

async function saveProviderMatch(normalized, hub) {
  const { _id, ...providerFields } = normalized;
  const previous = await Match.findById(normalized._id)
    .select("status providerStatus providerScores winner")
    .lean();
  const changed = !previous ||
    previous.status !== normalized.status ||
    previous.providerStatus !== normalized.providerStatus ||
    previous.winner !== normalized.winner ||
    JSON.stringify(previous.providerScores || []) !== JSON.stringify(normalized.providerScores);

  await Match.findOneAndUpdate(
    { _id },
    {
      $set: providerFields,
      $setOnInsert: { maxOvers: 20 }
    },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
  );

  if (changed) {
    hub?.publish(normalized._id, {
      type: "provider_score",
      status: normalized.status,
      providerStatus: normalized.providerStatus,
      providerScores: normalized.providerScores,
      syncedAt: normalized.providerLastSyncedAt
    });
  }
  if (normalized.status === "completed" && normalized.winner) {
    await settleCompletedOvers(normalized._id, hub);
  }
  return changed;
}
