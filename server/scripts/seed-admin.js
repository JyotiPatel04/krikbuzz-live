import bcrypt from "bcryptjs";
import { connectDatabase } from "../src/config/db.js";
import User from "../src/models/User.js";

await connectDatabase();
const email = process.env.ADMIN_EMAIL;
const password = process.env.ADMIN_PASSWORD;
if (!email || !password || password.length < 8) {
  console.error("Set ADMIN_EMAIL and ADMIN_PASSWORD with a password of at least 8 characters.");
  process.exit(1);
}
const passwordHash = await bcrypt.hash(password, 12);
await User.findOneAndUpdate(
  { email: email.toLowerCase() },
  { $set: { name: "Administrator", email: email.toLowerCase(), passwordHash, role: "admin" } },
  { upsert: true, new: true }
);
console.log(`Admin provisioned: ${email}`);
process.exit(0);
