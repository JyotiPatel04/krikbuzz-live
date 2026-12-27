import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.js";

describe("HTTP API", () => {
  it("returns the exact health contract", async () => {
    const response = await request(createApp()).get("/api/health");
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok" });
  });

  it("reports Gemini setup without exposing credentials", async () => {
    const response = await request(createApp()).get("/api/ai/status");
    expect(response.status).toBe(200);
    expect(response.body.provider).toBe("gemini");
    expect(response.body).not.toHaveProperty("apiKey");
    expect(response.body).not.toHaveProperty("secret");
  });

  it("reports CricketData configuration without exposing the API key", async () => {
    const response = await request(createApp()).get("/api/provider/status");
    expect(response.status).toBe(200);
    expect(typeof response.body.configured).toBe("boolean");
    expect([null, "cricapi"]).toContain(response.body.provider);
    expect(response.body).not.toHaveProperty("apiKey");
  });
});
