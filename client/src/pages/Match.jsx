import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { Send, WifiOff, Trophy, MessageCircle, Sparkles, Radio } from "lucide-react";
import { api } from "../services/api";
import { useAuth } from "../context/AuthContext";

export default function Match() {
  const { id } = useParams();
  const { user } = useAuth();
  const [match, setMatch] = useState(null);
  const [score, setScore] = useState(null);
  const [balls, setBalls] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [chat, setChat] = useState([]);
  const [connected, setConnected] = useState(false);
  const [chatText, setChatText] = useState("");
  const [chatError, setChatError] = useState("");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [analysis, setAnalysis] = useState("");
  const [aiConfigured, setAiConfigured] = useState(null);
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [prediction, setPrediction] = useState("");
  const [toast, setToast] = useState("");
  const lastSeq = useRef(Number(localStorage.getItem(`krikbuzz-seq-${id}`) || 0));
  const socketRef = useRef(null);

  async function refresh() {
    const [matchRes, leaderboardRes] = await Promise.all([
      api.get(`/matches/${id}`),
      api.get(`/matches/${id}/leaderboard`)
    ]);
    setMatch(matchRes.data.match);
    setScore(matchRes.data.scoreboard);
    setLeaderboard(leaderboardRes.data.leaderboard);
  }

  useEffect(() => {
    let disposed = false;
    let attempt = 0;
    refresh().catch(() => {});
    api.get("/ai/status").then((r) => setAiConfigured(r.data.configured)).catch(() => setAiConfigured(false));
    api.get(`/matches/${id}/balls?recent=12`).then((r) => setBalls(r.data.balls.reverse()));
    api.get(`/matches/${id}/chat`).then((r) => setChat(r.data.messages.map((m) => ({ type:"chat", id:m._id, senderName:m.senderName, text:m.text, timestamp:m.createdAt })))).catch(() => {});

    function connect() {
      if (disposed) return;
      const base = import.meta.env.VITE_WS_URL || `${location.protocol === "https:" ? "wss:" : "ws:"}//${location.hostname}:5000`;
      const socket = new WebSocket(`${base}/ws?matchId=${encodeURIComponent(id)}&since=${lastSeq.current}`);
      socketRef.current = socket;
      socket.onopen = () => { setConnected(true); attempt = 0; };
      socket.onclose = () => {
        setConnected(false);
        attempt += 1;
        setTimeout(connect, Math.min(1000 * (2 ** attempt), 15000));
      };
      socket.onerror = () => socket.close();
      socket.onmessage = (event) => {
        const message = JSON.parse(event.data);
        if (message.type === "ball" && typeof message.seq === "number") {
          if (message.seq <= lastSeq.current) return;
          if (message.seq > lastSeq.current + 1) {
            socket.send(JSON.stringify({ type: "resume", since: lastSeq.current }));
            return;
          }
          lastSeq.current = message.seq;
          localStorage.setItem(`krikbuzz-seq-${id}`, String(message.seq));
        }
        if (message.type === "ball") {
          setBalls((old) => [message, ...old].slice(0, 12));
          refresh().catch(() => {});
        }
        if (message.type === "commentary_update") {
          setBalls((old) => old.map((ball) => ball.seq === message.seq ? {...ball, commentary: message.commentary} : ball));
        }
        if (message.type === "chat") setChat((old) => old.some((item) => item.id === message.id) ? old : [...old, message].slice(-50));
        if (message.type === "leaderboard_update") setLeaderboard(message.leaderboard);
        if (message.type === "innings_summary" || message.type === "match_completed" || message.type === "provider_score") {
          refresh().catch(() => {});
        }
      };
    }
    connect();
    return () => { disposed = true; socketRef.current?.close(); };
  }, [id]);

  async function submitPrediction(bucket) {
    if (!user) return setToast("Sign in to make a prediction");
    const activeInningsBalls = balls.filter((ball) => ball.innings === score.innings);
    const nextOver = activeInningsBalls.length ? activeInningsBalls[0].over + 1 : 0;
    try {
      await api.post(`/matches/${id}/predictions`, { innings: score.innings, over: nextOver, bucket });
      setPrediction(bucket); setToast("Prediction locked");
    } catch (e) { setToast(e.response?.data?.error || "Could not submit prediction"); }
  }

  async function submitWinner(bucket) {
    if (!user) return setToast("Sign in to make a prediction");
    try {
      await api.post(`/matches/${id}/predictions`, { type:"winner", bucket });
      setToast("Match winner prediction submitted");
    } catch (e) { setToast(e.response?.data?.error || "Could not submit winner prediction"); }
  }

  async function sendChat(e) {
    e.preventDefault(); setChatError("");
    if (!user) return setChatError("Sign in to join the conversation.");
    try {
      const r = await api.post(`/matches/${id}/chat`, { text: chatText });
      setChatText("");
      setChat((old) => old.some((item) => item.id === r.data.id) ? old : [...old, {type:"chat", id:r.data.id, senderName:r.data.senderName, text:r.data.text, timestamp:r.data.timestamp}].slice(-50));
    } catch (e) { setChatError(e.response?.data?.error || "Message could not be sent"); }
  }

  async function ask(e) {
    e?.preventDefault();
    setAnswer("Checking the match records...");
    try { const r = await api.post(`/matches/${id}/ask`, { question }); setAnswer(r.data.answer); }
    catch (e) { setAnswer(e.response?.data?.error || "Could not answer right now."); }
  }

  async function getAnalysis() {
    setAnalysisLoading(true);
    setAnalysis("");
    try {
      const response = await api.get(`/matches/${id}/analysis`);
      setAnalysis(response.data.analysis);
    } catch (e) {
      setAnalysis(e.response?.data?.error || "Could not analyze this match right now.");
    } finally {
      setAnalysisLoading(false);
    }
  }

  if (!match || !score) return <div className="page"><div className="score-skeleton"/></div>;
  const activeProviderInnings = score.inningsScorecards?.find((item) => item.innings === score.innings);
  const battingTeam = activeProviderInnings?.team || (score.innings === 1 ? match.teamA : match.teamB);
  const bowlingTeam = battingTeam === match.teamA ? match.teamB : match.teamA;
  const teamCode = (name) => name.split(/\s+/).map((part) => part[0]).join("").slice(0, 3).toUpperCase();
  const winnerPredictionOpen = match.status === "upcoming" &&
    (!match.matchDate || new Date(match.matchDate).getTime() > Date.now());
  return (
    <div className="page match-page">
      {toast && <button className="toast" onClick={() => setToast("")}>{toast}</button>}
      <section className="score-header" aria-live="polite">
        <div className="match-title"><span className={match.status === "live" && connected ? "live-dot" : "offline-dot"}/><span>{match.source === "demo" ? "DEMO · SYNTHETIC" : `${match.source === "provider" ? "CRICKETDATA · " : ""}${match.status.toUpperCase()}`}</span><small>{match.status === "live" && !connected ? "RECONNECTING · " : ""}Innings {score.innings}</small></div>
        <div className="score-main">
          <div className="score-team"><span className="team-badge">{teamCode(battingTeam)}</span><div><strong>{battingTeam}</strong><span>Batting</span></div></div>
          <div className="score-number">{score.totalRuns === null
            ? <strong className="score-unavailable">Score unavailable</strong>
            : <><strong>{score.totalRuns}<b>/{score.wickets}</b></strong><span>{score.overs} OVERS · CRR {score.runRate}</span></>}
            {score.target !== null && <small className="chase-summary">Target {score.target} · Need {score.runsRequired} · RRR {score.requiredRunRate ?? "—"}</small>}
          </div>
          <div className="score-team away"><div><strong>{bowlingTeam}</strong><span>Bowling</span></div><span className="team-badge gold">{teamCode(bowlingTeam)}</span></div>
        </div>
      </section>

      <div className="dashboard-grid">
        <section className="panel commentary-panel">
          <PanelTitle icon={<Radio/>} title="Live commentary"/>
          {match.source === "provider" && <div className="empty provider-note">This provider feed supplies innings totals, not ball-by-ball commentary.</div>}
          <div className="over-strip">{balls.slice(0,6).map((b) => <span key={b.seq} className={b.wicket ? "wicket" : b.runs >= 4 ? "boundary" : ""}>{b.wicket ? "W" : b.runs}</span>)}</div>
          <div className="ball-feed">
            {balls.map((b) => <article key={b.seq} className="ball-row"><span className="ball-event">{b.wicket ? "W" : b.runs}</span><div><small>{b.over}.{b.ball} · Ball {b.seq}</small><p>{b.commentary || "Commentary updating..."}</p></div></article>)}
          </div>
        </section>

        <aside className="side-stack">
          {match.status === "live" && match.source !== "provider" && <section className="panel prediction-panel">
            <PanelTitle icon={<Trophy/>} title="Predict next over"/>
            <p>Runs in the upcoming over · innings {score.innings}</p>
            <div className="prediction-options">
              {["0-5","6-10","11+"].map((bucket) => <button key={bucket} className={prediction === bucket ? "selected" : ""} onClick={() => submitPrediction(bucket)}>{bucket}</button>)}
            </div>
            <small>{user ? "This prediction locks when the over begins." : "Sign in required"}</small>
          </section>}
          {winnerPredictionOpen && <section className="panel prediction-panel">
            <PanelTitle icon={<Trophy/>} title="Predict match winner"/>
            <div className="winner-options">{["teamA","teamB","draw"].map((bucket) => <button key={bucket} onClick={() => submitWinner(bucket)}>{bucket === "teamA" ? match.teamA : bucket === "teamB" ? match.teamB : "Draw"}</button>)}</div>
            <small>{user ? "Winner predictions close at match start." : "Sign in required"}</small>
          </section>
          }

          <section className="panel leaderboard-panel">
            <PanelTitle icon={<Trophy/>} title="Fan leaderboard"/>
            {leaderboard.length ? leaderboard.slice(0,5).map((row) => <div className="leader-row" key={row.username}><b>{row.rank}</b><span>{row.username}</span><strong>{row.totalPoints} pts</strong></div>) :
              <div className="empty">No predictions settled yet</div>}
          </section>
        </aside>

        <section className="panel chat-panel">
          <PanelTitle icon={<MessageCircle/>} title="Fan chat"/>
          <div className="chat-feed">
            {chat.length ? chat.map((m,i) => <div className="chat-message" key={m.id || i}><b>{m.senderName}</b><p>{m.text}</p></div>) : <div className="empty">Be the first fan to react</div>}
          </div>
          <form className="chat-form" onSubmit={sendChat}>
            <input aria-label="Chat message" maxLength="500" value={chatText} onChange={(e) => setChatText(e.target.value)} placeholder={user ? "Share a reaction..." : "Sign in to chat"} />
            <button aria-label="Send message"><Send size={18}/></button>
          </form>
          {chatError && <small className="error-text">{chatError}</small>}
        </section>

        <section className="panel ask-panel">
          <PanelTitle icon={<Sparkles/>} title="Ask the match"/>
          {aiConfigured !== null && <small className={aiConfigured ? "ai-status enabled" : "ai-status"}>{aiConfigured ? "Gemini configured" : "Gemini key not configured · score facts still work"}</small>}
          <div className="suggestions">
            {["Who is the top scorer?","What is the current score?","What is the run rate?"].map((q) => <button key={q} onClick={() => {setQuestion(q); setAnswer("Checking..."); api.post(`/matches/${id}/ask`,{question:q}).then(r=>setAnswer(r.data.answer)).catch(()=>setAnswer("Could not answer."));}}>{q}</button>)}
          </div>
          <form onSubmit={ask}>
            <input value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Ask a question about the match"/>
            <button><Send size={16}/></button>
          </form>
          {answer && <div className="ai-answer">{answer}</div>}
          <button className="analysis-button" onClick={getAnalysis} disabled={analysisLoading}>{analysisLoading ? "Analyzing verified match data..." : "Get AI match analysis"}</button>
          {analysis && <div className="ai-answer">{analysis}</div>}
        </section>
      </div>
      <section className="panel scorecard-panel">
        <PanelTitle icon={<Trophy/>} title="Scorecard"/>
        {match.source === "provider" && <div className="empty provider-note">{score.providerStatus || "Provider score snapshot"} · synced {score.providerLastSyncedAt ? new Date(score.providerLastSyncedAt).toLocaleTimeString() : "waiting"}</div>}
        {!score.inningsScorecards.length && <div className="empty">No score snapshot is available yet.</div>}
        {score.inningsScorecards.map((inningsScore) => {
          const inningsBattingTeam = inningsScore.team || (inningsScore.innings === 1 ? match.teamA : match.teamB);
          const inningsBowlingTeam = inningsBattingTeam === match.teamA ? match.teamB : match.teamA;
          return <div className="innings-scorecard" key={inningsScore.innings}>
            <div className="scorecard-heading">
              <h3>{inningsBattingTeam} · Innings {inningsScore.innings}</h3>
              <strong>{inningsScore.totalRuns}/{inningsScore.wickets} <small>({inningsScore.overs} ov)</small></strong>
            </div>
            {match.source === "provider"
              ? <p className="scorecard-extras">Player-level batting/bowling and delivery details are not included in the CricketData current-matches feed.</p>
              : <div className="scorecard-table-wrap">
              <table className="scorecard-table">
                <thead><tr><th>Batter</th><th>R</th><th>B</th><th>4s</th><th>6s</th><th>SR</th></tr></thead>
                <tbody>{inningsScore.batters.map((batter) => <tr key={batter.name}>
                  <td>{batter.name}{inningsScore.currentBatsmen.includes(batter.name) && !batter.dismissed ? " *" : ""}<small>{batter.dismissed ? batter.dismissal : inningsScore.currentBatsmen.includes(batter.name) ? "batting" : "not out"}</small></td>
                  <td>{batter.runs}</td><td>{batter.balls}</td><td>{batter.fours}</td><td>{batter.sixes}</td><td>{batter.strikeRate}</td>
                </tr>)}</tbody>
              </table>
              </div>}
            {match.source !== "provider" && <>
            <p className="scorecard-extras">Extras: {inningsScore.extras} · W {inningsScore.extrasByType.wides} · NB {inningsScore.extrasByType.noBalls} · B {inningsScore.extrasByType.byes} · LB {inningsScore.extrasByType.legByes}</p>
            {inningsScore.partnerships.length > 0 && <p className="scorecard-extras">Partnerships: {inningsScore.partnerships.map((stand, index) => `${stand.batters.join(" & ")} ${stand.runs} (${stand.legalBalls}b)${stand.wicket ? ` · wicket ${stand.wicket}` : " · current"}`).join(" | ")}</p>}
            <div className="scorecard-table-wrap">
              <table className="scorecard-table">
                <thead><tr><th>{inningsBowlingTeam} bowlers</th><th>O</th><th>R</th><th>W</th><th>Eco</th></tr></thead>
                <tbody>{inningsScore.bowlers.map((bowler) => <tr key={bowler.name}>
                  <td>{bowler.name}</td><td>{bowler.overs}</td><td>{bowler.runs}</td><td>{bowler.wickets}</td><td>{bowler.economy}</td>
                </tr>)}</tbody>
              </table>
            </div>
            {inningsScore.fallOfWickets.length > 0 && <p className="scorecard-extras">Fall of wickets: {inningsScore.fallOfWickets.map((entry) => `${entry.runs}-${entry.wicket} (${entry.batter}, ${entry.over})`).join(" · ")}</p>}
            {inningsScore.target !== null && <p className="scorecard-extras">Target {inningsScore.target} · Need {inningsScore.runsRequired} from {inningsScore.ballsRemaining} balls{inningsScore.requiredRunRate !== null ? ` · RRR ${inningsScore.requiredRunRate}` : ""}</p>}
            </>}
          </div>;
        })}
      </section>
      {match.status === "live" && !connected && <div className="offline-banner"><WifiOff size={16}/> Reconnecting to live match</div>}
    </div>
  );
}
function PanelTitle({icon,title}) { return <div className="panel-title">{icon}<h2>{title}</h2></div>; }
