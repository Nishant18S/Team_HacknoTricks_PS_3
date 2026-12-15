import { createContext, useContext, useEffect, useState } from "react";
import { api } from "../api/client.js";

const Ctx = createContext(null);

export function AppProvider({ children }) {
  const [user, setUser] = useState(undefined);       // undefined = still checking
  const [months, setMonths] = useState([]);
  const [month, setMonth] = useState("");

  useEffect(() => {
    api("/auth/me").then((d) => setUser(d.user)).catch(() => setUser(null));
  }, []);

  useEffect(() => {
    if (!user) return;
    api("/months").then((m) => { setMonths(m); setMonth((cur) => cur || m[m.length - 1] || ""); })
      .catch(() => setMonths([]));
  }, [user]);

  const login = async (email, password) => setUser((await api("/auth/login", { method: "POST", body: { email, password } })).user);
  const logout = async () => { await api("/auth/logout", { method: "POST" }); setUser(null); };

  return <Ctx.Provider value={{ user, login, logout, months, month, setMonth }}>{children}</Ctx.Provider>;
}

export const useApp = () => useContext(Ctx);
