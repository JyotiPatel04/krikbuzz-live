import { describe, expect, it } from "vitest";
import { predictionSchema } from "../../src/validators/features.js";

describe("prediction validation", () => {
  it("accepts only over buckets for over predictions", () => {
    expect(predictionSchema.safeParse({ innings: 1, over: 0, bucket: "6-10" }).success).toBe(true);
    expect(predictionSchema.safeParse({ innings: 1, over: 0, bucket: "teamA" }).success).toBe(false);
  });

  it("accepts only team choices for winner predictions", () => {
    expect(predictionSchema.safeParse({ type: "winner", bucket: "teamA" }).success).toBe(true);
    expect(predictionSchema.safeParse({ type: "winner", bucket: "11+" }).success).toBe(false);
  });
});
