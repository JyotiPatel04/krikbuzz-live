import { describe, it, expect } from "vitest";
import { fallbackBallCommentary, parseModerationResponse } from "../../src/services/aiService.js";

describe("AI fallbacks", () => {
  it("creates grounded wicket commentary", () => {
    const text = fallbackBallCommentary({ wicket: true, wicketType: "bowled", batter: "Gill", bowler: "Starc", runs: 0 });
    expect(text).toContain("WICKET");
  });
  it("creates grounded six commentary", () => {
    expect(fallbackBallCommentary({ wicket: false, runs: 6, extrasType: "none" })).toContain("SIX");
  });
  it("fails closed when the moderation provider does not return a decision", () => {
    expect(parseModerationResponse('{"allowed":false,"reason":"blocked"}')).toEqual({
      allowed: false, reason: "blocked"
    });
    expect(() => parseModerationResponse("not json")).toThrow();
    expect(() => parseModerationResponse('{"result":"unknown"}')).toThrow();
  });
});
