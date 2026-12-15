import { NavLink, Outlet } from "react-router-dom";
import { useApp } from "../context/AppContext.jsx";
import AlertToast from "./AlertToast.jsx";

const NAV = [
  ["/", "Overview"],
  ["/feeders", "Feeder losses"],
  ["/plan", "Inspection plan"],
  ["/live", "Live IoT"],
  ["/model", "Model quality", ["manager", "admin"]],
];

export default function Layout() {
  const { user, logout, months, month, setMonth } = useApp();
  return (
    <div className="shell">
      <aside className="side">
        <div className="brand">Grid<span>Sentinel</span></div>
        <nav>
          {NAV.filter(([, , roles]) => !roles || roles.includes(user.role)).map(([to, label]) => (
            <NavLink key={to} to={to} end={to === "/"}>{label}</NavLink>
          ))}
        </nav>
        <div className="side-foot">
          <div>{user.name}</div>
          <div className="muted">{user.role}</div>
          <button className="link" onClick={logout}>Sign out</button>
        </div>
      </aside>
      <main className="main">
        <div className="topbar">
          <label>
            Month&nbsp;
            <select value={month} onChange={(e) => setMonth(e.target.value)}>
              {months.map((m) => <option key={m}>{m}</option>)}
            </select>
          </label>
        </div>
        <Outlet />
      </main>
      <AlertToast />
    </div>
  );
}
