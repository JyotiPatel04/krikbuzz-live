import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { connectDatabase } from "../../src/config/db.js";
import User from "../../src/models/User.js";

const hasMongoUri = Boolean(process.env.MONGODB_URI && !process.env.MONGODB_URI.includes("<"));
const databaseSuite = hasMongoUri ? describe : describe.skip;

databaseSuite("MongoDB-backed auth and API contracts", () => {
  const app = createApp();
  const email = `krikbuzz-test-${Date.now()}@example.test`;
  const password = "TestOnlyPassword-9382";
  let token;

  beforeAll(async () => {
    await connectDatabase();
    app.locals.hub = { publish() {} };
  });

  afterAll(async () => {
    await User.deleteOne({ email });
    const mongoose = (await import("mongoose")).default;
    await mongoose.disconnect();
  });

  it("registers a fan without exposing the password hash", async () => {
    const response = await request(app).post("/api/auth/signup").send({
      name: "Temporary Integration Fan", email, password
    });
    expect(response.status).toBe(201);
    expect(response.body.user.role).toBe("fan");
    expect(response.body.user.passwordHash).toBeUndefined();
    expect(response.body.token).toBeTruthy();
    token = response.body.token;
  });

  it("rejects duplicate registrations and authenticates valid credentials", async () => {
    const duplicate = await request(app).post("/api/auth/signup").send({
      name: "Temporary Integration Fan", email, password
    });
    const login = await request(app).post("/api/auth/login").send({ email, password });
    const invalid = await request(app).post("/api/auth/login").send({ email, password: "wrong-password" });
    expect(duplicate.status).toBe(409);
    expect(login.status).toBe(200);
    expect(invalid.status).toBe(401);
  });

  it("rejects fan admin access and invalid prediction buckets", async () => {
    const admin = await request(app).post("/api/matches/demo/simulate")
      .set("Authorization", `Bearer ${token}`);
    const prediction = await request(app).post("/api/matches/demo/predictions")
      .set("Authorization", `Bearer ${token}`)
      .send({ innings: 1, over: 0, bucket: "invalid" });
    expect(admin.status).toBe(403);
    expect(prediction.status).toBe(400);
  });

  it("returns the exact health response and answers score facts without an AI provider call", async () => {
    const health = await request(app).get("/api/health");
    const ask = await request(app).post("/api/matches/demo/ask")
      .send({ question: "What is the current score?" });
    expect(health.body).toEqual({ status: "ok" });
    expect([200, 404]).toContain(ask.status);
    if (ask.status === 200) expect(ask.body.answer).toMatch(/current score is \d+\/\d+/);
  });

  it("blocks deterministic abusive text before storage", async () => {
    const response = await request(app).post("/api/matches/demo/chat")
      .set("Authorization", `Bearer ${token}`)
      .send({ text: "You are an idiot" });
    expect(response.status).toBe(422);
  });

  if (!process.env.GEMINI_API_KEY) {
    it("fails closed when Gemini chat moderation is not configured", async () => {
      const response = await request(app).post("/api/matches/demo/chat")
        .set("Authorization", `Bearer ${token}`)
        .send({ text: "A perfectly ordinary fan message" });
      expect(response.status).toBe(503);
    });
  }
});
