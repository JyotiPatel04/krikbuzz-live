import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { api } from "../services/api";

export default function Teams() {
  const { id } = useParams();
  const [teams, setTeams] = useState([]);
  const [team, setTeam] = useState(null);
  useEffect(() => {
    if (id) api.get(`/teams/${id}`).then((r) => setTeam(r.data.team)).catch(() => setTeam(null));
    else api.get("/teams").then((r) => setTeams(r.data.teams)).catch(() => setTeams([]));
  }, [id]);
  if (team) return <div className="page"><section className="hero compact"><div><span className="eyebrow">Team profile</span><h1>{team.name}</h1><p>{team.country}</p></div></section><section className="panel stat-panel"><h2>Squad</h2>{team.players?.length ? team.players.map((p) => <div className="leader-row" key={p._id}><span>{p.name}</span><strong>{p.role}</strong></div>) : <div className="empty">Squad not added</div>}</section></div>;
  return <div className="page"><section className="hero compact"><div><span className="eyebrow">Cricket</span><h1>Teams</h1></div></section><div className="match-grid">{teams.map((t) => <a className="match-card" href={`/teams/${t._id}`} key={t._id}><div className="team-row"><div className="team"><strong>{t.name}</strong></div><span>{t.ranking ? `#${t.ranking}` : "Unranked"}</span></div><div className="match-footer"><span>{t.matches} matches</span><span>{t.wins} wins</span></div></a>)}</div>{!teams.length && <div className="panel empty">No team profiles available</div>}</div>;
}
