import { createContext, useContext, useState } from "react";
import { api } from "../services/api";

const AuthContext = createContext(null);
export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => JSON.parse(localStorage.getItem("krikbuzz-user") || "null"));
  const loginState = (token, nextUser) => {
    localStorage.setItem("krikbuzz-token", token);
    localStorage.setItem("krikbuzz-user", JSON.stringify(nextUser));
    setUser(nextUser);
  };
  const logout = () => {
    api.post("/auth/logout").catch(() => {});
    localStorage.removeItem("krikbuzz-token");
    localStorage.removeItem("krikbuzz-user");
    setUser(null);
  };
  return <AuthContext.Provider value={{ user, loginState, logout }}>{children}</AuthContext.Provider>;
}
export const useAuth = () => useContext(AuthContext);
