import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Radio, Trophy } from "lucide-react";
import { api } from "../services/api";

export default function Home() {
  const [matches, setMatches] = useState(null);
  const [error, setError] = useState("");
  const [providerStatus, setProviderStatus] = useState(null);
  useEffect(() => {
    const refresh = () => {
      api.get("/matches").then((r) => { setMatches(r.data.matches); setError(""); }).catch((e) => setError(e.response?.data?.error || "Could not load matches"));
      api.get("/provider/status").then((r) => setProviderStatus(r.data)).catch(() => setProviderStatus(null));
    };
    refresh();
    const timer = setInterval(refresh, 300000);
    return () => clearInterval(timer);
  }, []);
  if (!matches) return <div className="page"><div className="skeleton wide"/></div>;
  return (
    <div className="page">
      <section className="hero">
        <div><span className="eyebrow"><Radio size={14}/> Live match centre</span><h1>Match Centre</h1><p>Every delivery. Every moment.</p></div>
        <Trophy className="hero-icon" size={72}/>
      </section>
      {error && <div className="error">{error}</div>}
      {providerStatus && <div className="provider-status-banner">
        {providerStatus.configured
          ? `CricketData configured · ${providerStatus.lastSuccessfulSyncAt ? `last sync ${new Date(providerStatus.lastSuccessfulSyncAt).toLocaleTimeString()}` : "waiting for first sync"}`
          : "Synthetic demo only · configure a CricketData API key for real provider matches"}
      </div>}
      <div className="match-grid">
        {matches.map((match) => (
          <Link to={`/match/${match._id}`} className="match-card" key={match._id}>
            <div className="match-meta"><span className={match.status === "live" ? "live-dot" : "offline-dot"}/>{match.source === "demo" ? "DEMO · SYNTHETIC · " : `${match.status.toUpperCase()}${match.source === "provider" ? " · CRICKETDATA" : ""} · `}{match.title}</div>
            <div className="team-row"><div className="team"><strong>{match.teamA}</strong></div><span className="versus">vs</span><div className="team right"><strong>{match.teamB}</strong></div></div>
            <div className="match-footer"><span>Innings {match.currentInnings}</span><span>Enter match →</span></div>
          </Link>
        ))}
      </div>
    </div>
  );
}
