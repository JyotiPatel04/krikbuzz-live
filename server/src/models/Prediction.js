import mongoose from "mongoose";

const predictionSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  matchId: { type: String, required: true, index: true },
  innings: { type: Number, default: null },
  over: { type: Number, default: null },
  cycle: { type: Number, default: 1 },
  type: { type: String, enum: ["over", "winner"], default: "over" },
  bucket: { type: String, enum: ["0-5", "6-10", "11+", "teamA", "teamB", "draw"], required: true },
  points: { type: Number, default: null },
  settled: { type: Boolean, default: false }
}, { timestamps: true });

predictionSchema.index({ userId: 1, matchId: 1, cycle: 1, innings: 1, over: 1 }, { unique: true });
predictionSchema.index({ matchId: 1, settled: 1, innings: 1, over: 1 });
export default mongoose.model("Prediction", predictionSchema);
