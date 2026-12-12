"use client";

import { useState } from "react";

async function post(path, body) {
  const r = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return r.json();
}

export default function AuthCard({ subtitle, onAuth }) {
  const [mode, setMode] = useState("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (ev) => {
    ev.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const d = await post(`/api/auth/${mode}`, { username, password });
      if (d.player) onAuth(d.player);
      else setError(d.error || "Could not sign in");
    } catch {
      setError("Could not reach the server");
    } finally {
      setBusy(false);
    }
  };

  const switchMode = (next) => {
    setMode(next);
    setError("");
  };

  return (
    <div className="card">
      <div className="chips">
        <button type="button" className={`chip ${mode === "login" ? "picked" : ""}`} onClick={() => switchMode("login")}>
          Sign in
        </button>
        <button type="button" className={`chip ${mode === "signup" ? "picked" : ""}`} onClick={() => switchMode("signup")}>
          Create account
        </button>
      </div>
      <form onSubmit={submit}>
        <div className="row">
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Username"
            maxLength={20}
            autoComplete="username"
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
          />
          <button type="submit" disabled={busy}>
            {mode === "login" ? "Sign in" : "Create account"}
          </button>
        </div>
      </form>
      <div className="notice">{error}</div>
      {subtitle && <p className="tagline">{subtitle}</p>}
    </div>
  );
}
