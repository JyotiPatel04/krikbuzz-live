import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../services/api";
import { useAuth } from "../context/AuthContext";

export default function Login() {
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const { loginState } = useAuth();
  const navigate = useNavigate();
  async function submit(e) {
    e.preventDefault(); setLoading(true); setError("");
    try { const r = await api.post("/auth/login", form); loginState(r.data.token, r.data.user); navigate("/match/demo"); }
    catch (e) { setError(e.response?.data?.error || "Login failed"); } finally { setLoading(false); }
  }
  return <AuthCard title="Welcome back" subtitle="Sign in to make predictions and join the chat">
    <form onSubmit={submit}>
      <label>Email<input type="email" required value={form.email} onChange={(e) => setForm({...form,email:e.target.value})}/></label>
      <label>Password<input type="password" required value={form.password} onChange={(e) => setForm({...form,password:e.target.value})}/></label>
      {error && <div className="error">{error}</div>}
      <button className="primary" disabled={loading}>{loading ? "Signing in..." : "Sign in"}</button>
      <p>New fan? <Link to="/signup">Create account</Link></p>
    </form>
  </AuthCard>;
}
