import { useEffect, useState } from "react";
import { api } from "../services/api";

export default function Admin() {
  const [stats, setStats] = useState(null);
  const [users, setUsers] = useState([]);
  const [messages, setMessages] = useState([]);
  const [providerStatus, setProviderStatus] = useState(null);
  const [providerSyncing, setProviderSyncing] = useState(false);
  const [message, setMessage] = useState("");
  const [matchForm, setMatchForm] = useState({ title:"", teamA:"", teamB:"", status:"upcoming", format:"T20", category:"International", venue:"", matchDate:"" });
  useEffect(() => {
    api.get("/admin/stats").then((r) => setStats(r.data.stats)).catch(() => setStats(null));
    api.get("/admin/users").then((r) => setUsers(r.data.users)).catch(() => {});
    api.get("/admin/chat").then((r) => setMessages(r.data.messages)).catch(() => {});
    api.get("/provider/status").then((r) => setProviderStatus(r.data)).catch(() => setProviderStatus(null));
  }, []);
  async function syncProvider() {
    setProviderSyncing(true);
    try {
      const response = await api.post("/admin/provider/sync");
      setMessage(`CricketData sync complete: ${response.data.synced} match updates.`);
      const status = await api.get("/provider/status");
      setProviderStatus(status.data);
    } catch (e) {
      setMessage(e.response?.data?.error || "CricketData sync failed");
    } finally {
      setProviderSyncing(false);
    }
  }
  async function setRole(id, role) {
    try { await api.patch(`/admin/users/${id}`, { role }); setUsers((old) => old.map((u) => u._id === id ? {...u, role} : u)); }
    catch (e) { setMessage(e.response?.data?.error || "Could not update user"); }
  }
  async function removeChat(id) {
    await api.delete(`/admin/chat/${id}`).catch(() => {});
    setMessages((old) => old.filter((m) => m._id !== id));
  }
  async function createMatch(e) {
    e.preventDefault();
    try {
      await api.post("/admin/matches", matchForm);
      setMessage("Match created");
      setMatchForm({ title:"", teamA:"", teamB:"", status:"upcoming", format:"T20", category:"International", venue:"", matchDate:"" });
    } catch (e) { setMessage(e.response?.data?.error || "Could not create match"); }
  }
  return <div className="page"><section className="hero compact"><div><span className="eyebrow">Administration</span><h1>Admin dashboard</h1></div></section>
    {message && <div className="error">{message}</div>}
    {stats && <div className="stat-grid admin-stats">{Object.entries(stats).map(([key,value]) => <div key={key}><strong>{value}</strong><span>{key}</span></div>)}</div>}
    <section className="panel provider-admin">
      <div className="panel-title"><h2>CricketData provider</h2></div>
      <div className="provider-admin-body">
        <div>
          <strong>{providerStatus?.configured ? "Configured" : "API key required"}</strong>
          <small>{providerStatus?.lastSuccessfulSyncAt ? `Last successful sync: ${new Date(providerStatus.lastSuccessfulSyncAt).toLocaleString()}` : "No successful provider sync yet."}</small>
          {providerStatus?.lastError && <small className="error-text">{providerStatus.lastError}</small>}
        </div>
        <button className="analysis-button" onClick={syncProvider} disabled={!providerStatus?.configured || providerSyncing}>
          {providerSyncing ? "Syncing..." : "Sync provider matches"}
        </button>
      </div>
    </section>
    <form className="panel auth-card-inline" onSubmit={createMatch}><h2>Create match</h2><label>Title<input value={matchForm.title} onChange={(e)=>setMatchForm({...matchForm,title:e.target.value})} required/></label><label>Team A<input value={matchForm.teamA} onChange={(e)=>setMatchForm({...matchForm,teamA:e.target.value})} required/></label><label>Team B<input value={matchForm.teamB} onChange={(e)=>setMatchForm({...matchForm,teamB:e.target.value})} required/></label><label>Venue<input value={matchForm.venue} onChange={(e)=>setMatchForm({...matchForm,venue:e.target.value})}/></label><label>Date and time<input type="datetime-local" value={matchForm.matchDate} onChange={(e)=>setMatchForm({...matchForm,matchDate:e.target.value ? new Date(e.target.value).toISOString() : ""})}/></label><button className="primary">Create match</button></form>
    <div className="dashboard-grid"><section className="panel"><div className="panel-title"><h2>Users</h2></div>{users.map((u) => <div className="leader-row admin-row" key={u._id}><span>{u.name}<small>{u.email}</small></span><select value={u.role} onChange={(e) => setRole(u._id,e.target.value)}><option>fan</option><option>admin</option></select></div>)}</section>
    <section className="panel"><div className="panel-title"><h2>Chat moderation</h2></div>{messages.map((m) => <div className="leader-row admin-row" key={m._id}><span>{m.senderName}<small>{m.text}</small></span><button onClick={() => removeChat(m._id)}>Delete</button></div>)}</section></div>
  </div>;
}
