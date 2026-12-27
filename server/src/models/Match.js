import mongoose from "mongoose";

const providerScoreSchema = new mongoose.Schema({
  innings: { type: Number, required: true },
  team: { type: String, default: "" },
  inningLabel: { type: String, default: "" },
  runs: { type: Number, required: true },
  wickets: { type: Number, required: true },
  overs: { type: String, required: true },
  legalBalls: { type: Number, required: true }
}, { _id: false });

const matchSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  title: { type: String, required: true },
  teamA: { type: String, required: true },
  teamB: { type: String, required: true },
  status: { type: String, enum: ["upcoming", "live", "completed"], default: "live" },
  format: { type: String, enum: ["T20", "ODI", "Test", "Domestic", "International", "Other"], default: "T20" },
  category: { type: String, enum: ["International", "Domestic", "Tournament"], default: "International" },
  tournament: { type: String, default: "" },
  venue: { type: String, default: "" },
  matchDate: { type: Date },
  toss: { type: String, default: "" },
  target: { type: Number, default: null },
  winner: { type: String, enum: ["teamA", "teamB", "draw", null], default: null },
  requiredRunRate: { type: String, default: null },
  result: { type: String, default: "" },
  playerOfTheMatch: { type: String, default: "" },
  teamAId: { type: mongoose.Schema.Types.ObjectId, ref: "Team", default: null },
  teamBId: { type: mongoose.Schema.Types.ObjectId, ref: "Team", default: null },
  source: { type: String, enum: ["demo", "provider"], default: "demo" },
  providerMatchId: { type: String, default: "" },
  providerStatus: { type: String, default: "" },
  providerScores: { type: [providerScoreSchema], default: [] },
  providerLastSyncedAt: { type: Date, default: null },
  currentInnings: { type: Number, default: 1 },
  lockedInnings: { type: Number, default: null },
  lockedOver: { type: Number, default: null },
  cycle: { type: Number, default: 1 },
  demoVersion: { type: Number, default: 2 },
  maxOvers: { type: Number, default: 20 },
  inningsSummaries: { type: Array, default: [] },
  currentBatsmen: { type: Array, default: [] },
  currentBowler: { type: String, default: "" },
  partnership: { type: Object, default: { runs: 0, balls: 0 } },
  simulatorLock: { owner: String, expiresAt: Date },
  nextSimulatorAt: { type: Date, default: null }
}, { timestamps: true });

matchSchema.index({ status: 1, updatedAt: -1 });
matchSchema.index({ source: 1, providerMatchId: 1 });
export default mongoose.model("Match", matchSchema);
