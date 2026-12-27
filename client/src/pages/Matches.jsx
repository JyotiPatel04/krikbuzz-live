import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../services/api";

export default function Matches() {
  const { status = "live" } = useParams();
  const [matches, setMatches] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    setMatches(null);
    const refresh = () => api.get(`/matches?status=${encodeURIComponent(status)}`)
      .then((response) => { setMatches(response.data.matches); setError(""); })
      .catch((e) => setError(e.response?.data?.error || "Could not load matches"));
    refresh();
    const timer = setInterval(refresh, 300000);
    return () => clearInterval(timer);
  }, [status]);
  const title = status.charAt(0).toUpperCase() + status.slice(1);
  return <div className="page">
    <section className="hero compact"><div><span className="eyebrow">Match centre</span><h1>{title} matches</h1></div></section>
    {error && <div className="error">{error}</div>}
    {!matches ? <div className="skeleton wide"/> :
      matches.length ? <div className="match-grid">{matches.map((match) => <Link className="match-card" to={`/match/${match._id}`} key={match._id}>
        <div className="match-meta"><span className={match.status === "live" ? "live-dot" : "offline-dot"}/>{match.source === "demo" ? "DEMO · SYNTHETIC" : `${match.status.toUpperCase()}${match.source === "provider" ? " · CRICKETDATA" : ""}`} · {match.format || "T20"}</div>
        <div className="team-row"><div className="team"><strong>{match.teamA}</strong></div><span className="versus">vs</span><div className="team right"><strong>{match.teamB}</strong></div></div>
        <div className="match-footer"><span>{match.venue || "Venue to be confirmed"}</span><span>{match.matchDate ? new Date(match.matchDate).toLocaleDateString() : "Match centre"}</span></div>
      </Link>)}</div> : <div className="panel empty">No {status} matches available</div>}
  </div>;
}
