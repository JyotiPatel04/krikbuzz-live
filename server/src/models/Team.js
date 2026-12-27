import mongoose from "mongoose";

const teamSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, unique: true },
  shortName: { type: String, required: true, trim: true, maxlength: 10 },
  logo: { type: String, default: "" },
  country: { type: String, required: true },
  players: [{ type: mongoose.Schema.Types.ObjectId, ref: "Player" }],
  matches: { type: Number, default: 0 },
  wins: { type: Number, default: 0 },
  losses: { type: Number, default: 0 },
  ranking: { type: Number, default: null }
}, { timestamps: true });

teamSchema.index({ country: 1, name: 1 });
export default mongoose.model("Team", teamSchema);
