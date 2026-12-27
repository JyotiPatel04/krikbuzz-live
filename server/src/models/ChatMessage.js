import mongoose from "mongoose";

const chatSchema = new mongoose.Schema({
  matchId: { type: String, required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  senderName: { type: String, required: true },
  text: { type: String, required: true, maxlength: 500 }
}, { timestamps: true });

chatSchema.index({ matchId: 1, createdAt: -1 });
export default mongoose.model("ChatMessage", chatSchema);
