import { Routes, Route, Link, Navigate } from "react-router-dom";
import { Radio, UserRound } from "lucide-react";
import Home from "./pages/Home";
import Match from "./pages/Match";
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import Matches from "./pages/Matches";
import Teams from "./pages/Teams";
import Players from "./pages/Players";
import Profile from "./pages/Profile";
import Admin from "./pages/Admin";
import { useAuth } from "./context/AuthContext";

export default function App() {
  const { user, logout } = useAuth();
  return (
    <div className="app-shell">
      <header className="topbar">
        <Link className="brand" to="/"><span className="brand-mark">K</span><span>Krikbuzz <b>LIVE</b></span></Link>
        <nav><Link to="/">Matches</Link><Link to="/matches/live">Live</Link><Link to="/matches/upcoming">Upcoming</Link><Link to="/matches/completed">Completed</Link><Link to="/teams">Teams</Link><Link to="/players">Players</Link></nav>
        {user ? <div className="profile-actions"><Link className="profile-button" to="/profile"><UserRound size={18}/><span>{user.name}</span></Link>{user.role === "admin" && <Link className="login-button" to="/admin">Admin</Link>}<button className="logout-button" onClick={logout}>Logout</button></div> :
          <Link className="login-button" to="/login">Sign in</Link>}
      </header>
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/match/:id" element={<Match />} />
          <Route path="/matches/:status" element={<Matches />} />
          <Route path="/teams" element={<Teams />} />
          <Route path="/teams/:id" element={<Teams />} />
          <Route path="/players" element={<Players />} />
          <Route path="/players/:id" element={<Players />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/admin" element={user?.role === "admin" ? <Admin /> : <Navigate to="/login" replace />} />
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <div className="live-footer"><Radio size={13}/> Krikbuzz Live Match Centre</div>
    </div>
  );
}
