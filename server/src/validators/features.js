import { z } from "zod";

const overPredictionSchema = z.object({
  type: z.literal("over").default("over"),
  innings: z.number().int().min(1).max(2),
  over: z.number().int().min(0).max(49),
  bucket: z.enum(["0-5", "6-10", "11+"])
});

const winnerPredictionSchema = z.object({
  type: z.literal("winner"),
  bucket: z.enum(["teamA", "teamB", "draw"])
});

export const predictionSchema = z.union([overPredictionSchema, winnerPredictionSchema]);
export const chatSchema = z.object({ text: z.string().trim().min(1).max(500) });
export const askSchema = z.object({ question: z.string().trim().min(3).max(300) });
