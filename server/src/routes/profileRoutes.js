import { Router } from "express";
import { z } from "zod";
import { authenticate } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import Prediction from "../models/Prediction.js";

const router = Router();
const profileSchema = z.object({
  name: z.string().trim().min(2).max(80).optional()
});

router.get("/", authenticate, async (req, res) => {
  res.json({ user: { id: req.user._id, name: req.user.name, email: req.user.email, role: req.user.role } });
});

router.patch("/", authenticate, validate(profileSchema), async (req, res) => {
  if (req.body.name) req.user.name = req.body.name;
  await req.user.save();
  res.json({ user: { id: req.user._id, name: req.user.name, email: req.user.email, role: req.user.role } });
});

router.get("/predictions", authenticate, async (req, res) => {
  const predictions = await Prediction.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(100).lean();
  res.json({ predictions });
});

export default router;
