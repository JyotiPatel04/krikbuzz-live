import { Router } from "express";
import { signup, login } from "../controllers/authController.js";
import { validate } from "../middleware/validate.js";
import { signupSchema, loginSchema } from "../validators/auth.js";
import { authenticate } from "../middleware/auth.js";

const router = Router();
router.post("/signup", validate(signupSchema), signup);
router.post("/login", validate(loginSchema), login);
router.post("/logout", authenticate, (req, res) => res.json({ status: "logged_out" }));
export default router;
