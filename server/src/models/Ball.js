import mongoose from "mongoose";

const ballSchema = new mongoose.Schema({
  matchId: { type: String, required: true, index: true },
  seq: { type: Number, required: true },
  innings: { type: Number, required: true },
  cycle: { type: Number, default: 1, index: true },
  over: { type: Number, required: true },
  ball: { type: Number, required: true },
  batter: { type: String, required: true },
  nonStriker: { type: String, default: "" },
  strikerAfter: { type: String, default: "" },
  nonStrikerAfter: { type: String, default: "" },
  dismissedBatter: { type: String, default: "" },
  bowler: { type: String, required: true },
  runs: { type: Number, required: true, min: 0 },
  extras: { type: Number, default: 0, min: 0 },
  totalRuns: { type: Number, required: true, min: 0 },
  wicket: { type: Boolean, default: false },
  wicketType: { type: String, default: null },
  isLegal: { type: Boolean, required: true },
  extrasType: { type: String, enum: ["none", "wide", "no-ball", "bye", "leg-bye"], default: "none" },
  commentary: { type: String, default: "" }
}, { timestamps: true });

ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });
ballSchema.index({ matchId: 1, innings: 1, over: 1, seq: 1 });
ballSchema.index({ matchId: 1, cycle: 1, innings: 1, seq: 1 });
ballSchema.index({ matchId: 1, createdAt: -1 });
export default mongoose.model("Ball", ballSchema);
