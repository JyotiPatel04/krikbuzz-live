import { ZodError } from "zod";

export function validate(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      return res.status(400).json({
        error: "Validation failed",
        details: result.error.flatten()
      });
    }
    req.body = result.data;
    next();
  };
}

export function errorHandler(err, req, res, next) {
  if (err instanceof ZodError) return res.status(400).json({ error: "Validation failed", details: err.flatten() });
  if (err.message === "Origin is not allowed") return res.status(403).json({ error: "Origin is not allowed" });
  if (err.code === 11000) return res.status(409).json({ error: "Duplicate prediction or user" });
  console.error(err);
  res.status(err.status || 500).json({ error: err.status ? err.message : "Internal server error" });
}
