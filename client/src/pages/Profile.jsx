import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { api } from "../services/api";

export default function Profile() {
  const { user, loginState } = useAuth();
  const [name, setName] = useState(user?.name || "");
  const [predictions, setPredictions] = useState([]);
  const [message, setMessage] = useState("");
  useEffect(() => { if (user) api.get("/profile/predictions").then((r) => setPredictions(r.data.predictions)).catch(() => {}); }, [user]);
  if (!user) return <Navigate to="/login" replace />;
  async function save(e) {
    e.preventDefault();
    try { const r = await api.patch("/profile", { name }); loginState(localStorage.getItem("krikbuzz-token"), r.data.user); setMessage("Profile updated"); }
    catch (e) { setMessage(e.response?.data?.error || "Could not update profile"); }
  }
  return <div className="page"><section className="hero compact"><div><span className="eyebrow">Fan account</span><h1>{user.name}</h1></div></section><div className="dashboard-grid"><form className="panel auth-card-inline" onSubmit={save}><h2>Profile details</h2><label>Name<input value={name} onChange={(e) => setName(e.target.value)} required/></label><button className="primary">Save profile</button>{message && <small>{message}</small>}</form><section className="panel"><div className="panel-title"><h2>Prediction history</h2></div>{predictions.map((p) => <div className="leader-row" key={p._id}><span>{p.type === "winner" ? "Match winner" : `Over ${p.over}`}</span><strong>{p.bucket}</strong></div>)}</section></div></div>;
}
