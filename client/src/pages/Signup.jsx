import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../services/api";
import { useAuth } from "../context/AuthContext";

export default function Signup() {
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [error, setError] = useState("");
  const { loginState } = useAuth();
  const navigate = useNavigate();
  async function submit(e) {
    e.preventDefault(); setError("");
    try { const r = await api.post("/auth/signup", form); loginState(r.data.token, r.data.user); navigate("/match/demo"); }
    catch (e) { setError(e.response?.data?.error || "Signup failed"); }
  }
  return <AuthCard title="Join the crowd" subtitle="Create your free fan account">
    <form onSubmit={submit}>
      <label>Name<input required minLength="2" value={form.name} onChange={(e) => setForm({...form,name:e.target.value})}/></label>
      <label>Email<input type="email" required value={form.email} onChange={(e) => setForm({...form,email:e.target.value})}/></label>
      <label>Password<input type="password" required minLength="8" value={form.password} onChange={(e) => setForm({...form,password:e.target.value})}/></label>
      {error && <div className="error">{error}</div>}
      <button className="primary">Create account</button>
      <p>Already a fan? <Link to="/login">Sign in</Link></p>
    </form>
  </AuthCard>;
}
function AuthCard({title, subtitle, children}) {
  return <div className="auth-page"><div className="auth-card"><div className="brand-mark large">K</div><h1>{title}</h1><p>{subtitle}</p>{children}</div></div>;
}
