import mongoose from "mongoose";

const playerSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  image: { type: String, default: "" },
  country: { type: String, required: true },
  role: { type: String, enum: ["Batter", "Bowler", "All-rounder", "Wicket-keeper"], required: true },
  battingStyle: { type: String, default: "" },
  bowlingStyle: { type: String, default: "" },
  team: { type: mongoose.Schema.Types.ObjectId, ref: "Team", default: null },
  stats: {
    matches: { type: Number, default: 0 },
    runs: { type: Number, default: 0 },
    average: { type: Number, default: 0 },
    strikeRate: { type: Number, default: 0 },
    wickets: { type: Number, default: 0 },
    economy: { type: Number, default: 0 }
  }
}, { timestamps: true });

playerSchema.index({ name: "text", country: 1 });
export default mongoose.model("Player", playerSchema);
