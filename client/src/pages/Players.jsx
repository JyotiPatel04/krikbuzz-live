import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { api } from "../services/api";

export default function Players() {
  const { id } = useParams();
  const [players, setPlayers] = useState([]);
  const [player, setPlayer] = useState(null);
  useEffect(() => {
    if (id) api.get(`/players/${id}`).then((r) => setPlayer(r.data.player)).catch(() => setPlayer(null));
    else api.get("/players").then((r) => setPlayers(r.data.players)).catch(() => setPlayers([]));
  }, [id]);
  if (player) return <div className="page"><section className="hero compact"><div><span className="eyebrow">Player profile</span><h1>{player.name}</h1><p>{player.country} · {player.role}</p></div></section><section className="panel stat-panel"><div className="stat-grid"><Stat label="Matches" value={player.stats.matches}/><Stat label="Runs" value={player.stats.runs}/><Stat label="Average" value={player.stats.average}/><Stat label="Strike rate" value={player.stats.strikeRate}/><Stat label="Wickets" value={player.stats.wickets}/><Stat label="Economy" value={player.stats.economy}/></div></section></div>;
  return <div className="page"><section className="hero compact"><div><span className="eyebrow">Cricket</span><h1>Players</h1></div></section><div className="match-grid">{players.map((p) => <a className="match-card" href={`/players/${p._id}`} key={p._id}><div className="team-row"><div className="team"><strong>{p.name}</strong></div><span>{p.role}</span></div><div className="match-footer"><span>{p.country}</span><span>{p.team?.name || "Free agent"}</span></div></a>)}</div>{!players.length && <div className="panel empty">No player profiles available</div>}</div>;
}
function Stat({label,value}) { return <div><strong>{value}</strong><span>{label}</span></div>; }
