import { useState } from "react";
import { useApp } from "../context/AppContext.jsx";

export default function Login() {
  const { login } = useApp();
  const [email, setEmail] = useState("manager@gridsentinel.local");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError("");
    try { await login(email, password); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  return (
    <div className="login-wrap">
      <form className="login card" onSubmit={submit}>
        <div className="brand big">Grid<span>Sentinel</span></div>
        <p className="muted">AT&amp;C loss and theft-inspection intelligence</p>
        <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
        {error && <div className="error">{error}</div>}
        <button className="btn" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        <p className="muted small">Demo users are listed in README.md (admin, manager, officer).</p>
      </form>
    </div>
  );
}
