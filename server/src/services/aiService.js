import { GoogleGenAI } from "@google/genai";
import { env } from "../config/env.js";

function model() {
  if (!env.geminiApiKey) return null;
  return new GoogleGenAI({ apiKey: env.geminiApiKey });
}

async function generateWithTimeout(ai, prompt, timeoutMs = 20000) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("Gemini request timed out")), timeoutMs);
  });
  try {
    const result = await Promise.race([
      ai.interactions.create({ model: env.geminiModel, input: prompt }),
      timeout
    ]);
    const text = result.output_text?.trim();
    if (!text) throw new Error("Gemini returned no text");
    return text;
  } finally {
    clearTimeout(timer);
  }
}

export function fallbackBallCommentary(ball) {
  if (ball.wicket) return `WICKET! ${ball.batter} is dismissed ${ball.wicketType || "by the bowler"}.`;
  if (ball.runs >= 6) return "SIX! That has been launched into the crowd.";
  if (ball.runs === 4) return "FOUR! Crisp timing finds the boundary.";
  if (ball.extrasType === "wide") return "Wide ball.";
  if (ball.extrasType === "no-ball") return "No ball.";
  if (ball.runs === 0) return "Dot ball. The bowler wins this one.";
  return `${ball.runs} run${ball.runs === 1 ? "" : "s"} from the delivery.`;
}

export async function generateBallCommentaryBatch(balls) {
  const fallbacks = balls.map((ball) => ({
    seq: ball.seq,
    commentary: fallbackBallCommentary(ball),
    generatedByAi: false
  }));
  const ai = model();
  if (!ai) return fallbacks;
  try {
    const input = balls.map((ball) => ({
      seq: ball.seq, batter: ball.batter, bowler: ball.bowler,
      runs: ball.runs, extras: ball.extrasType, totalRuns: ball.totalRuns,
      wicket: ball.wicket, wicketType: ball.wicketType
    }));
    const prompt = `For each delivery, write one short cricket commentary line based only on the supplied data. Return only a JSON array with objects {"seq": integer, "commentary": string}, one per input delivery, preserving seq. Never add statistics or details not present in the input. Deliveries: ${JSON.stringify(input)}`;
    const text = await generateWithTimeout(ai, prompt);
    const parsed = JSON.parse(text.match(/\[[\s\S]*\]/)?.[0] || "null");
    if (!Array.isArray(parsed)) return fallbacks;
    const bySeq = new Map(parsed.filter((entry) => Number.isSafeInteger(entry.seq) && typeof entry.commentary === "string")
      .map((entry) => [entry.seq, entry.commentary.trim().slice(0, 180)]));
    return fallbacks.map((entry) => bySeq.has(entry.seq)
      ? { ...entry, commentary: bySeq.get(entry.seq), generatedByAi: true }
      : entry);
  } catch (error) {
    console.warn("Gemini commentary batch unavailable:", error.message);
    return fallbacks;
  }
}

export async function moderateText(text) {
  const preliminary = /\b(?:fuck|shit|bitch|idiot|asshole|bastard)\b/i.test(text);
  if (preliminary) return { allowed: false, reason: "The message contains abusive language." };
  const ai = model();
  if (!ai) throw new Error("Gemini moderation is not configured");
  try {
    const prompt = `Moderate this fan chat message for abusive, hateful, violent, or sexual content. Reply JSON {"allowed":true} or {"allowed":false,"reason":"..."}. Message: ${JSON.stringify(text)}`;
    const responseText = await generateWithTimeout(ai, prompt);
    return parseModerationResponse(responseText);
  } catch (error) {
    console.warn("Gemini moderation unavailable:", error.message);
    throw aiServiceError(error);
  }
}

export function parseModerationResponse(responseText) {
  const jsonText = responseText.match(/\{[\s\S]*\}/)?.[0];
  if (!jsonText) throw new Error("Gemini returned an invalid moderation response");
  const result = JSON.parse(jsonText);
  if (typeof result.allowed !== "boolean") throw new Error("Gemini returned an invalid moderation decision");
  return {
    allowed: result.allowed,
    reason: result.allowed ? "" : String(result.reason || "Message blocked by moderation").slice(0, 200)
  };
}

export async function askQuestion(question, context) {
  const ai = model();
  if (!ai) return "I cannot determine that from the available match data.";
  try {
    const prompt = `Answer only from this verified match context: ${JSON.stringify(context)}. Question: ${JSON.stringify(question)}. If unsupported, say exactly: I cannot determine that from the available match data.`;
    return await generateWithTimeout(ai, prompt);
  } catch (error) {
    console.warn("Gemini match answer unavailable:", error.message);
    throw aiServiceError(error);
  }
}

export async function generateInningsSummary(context) {
    const ai = model();
    const fallback = [
      `Top batter: ${context.topBatter.name} scored ${context.topBatter.runs}.`,
      `Wickets fallen: ${context.wickets}.`,
      `Highest-scoring over: ${context.highestOver}.`
    ];
    if (!ai) return fallback;
    try {
      const prompt = `Create exactly three short highlights using only this verified context: ${JSON.stringify(context)}. Return a JSON array of three strings.`;
      const text = await generateWithTimeout(ai, prompt);
      const parsed = JSON.parse(text.match(/\[[\s\S]*\]/)?.[0] || "null");
      return Array.isArray(parsed) && parsed.length === 3 ? parsed.map((line) => String(line).slice(0, 200)) : fallback;
    } catch (error) {
      console.warn("Gemini innings summary unavailable:", error.message);
      return fallback;
  }
}

function aiServiceError(error) {
  const limited = error?.status === 429 || error?.code === "RESOURCE_EXHAUSTED";
  const serviceError = new Error(limited ? "AI request limit reached. Try again shortly." : "AI service is temporarily unavailable.");
  serviceError.status = limited ? 429 : 503;
  return serviceError;
}
