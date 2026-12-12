"use client";

import { useEffect, useState } from "react";
import { useEvents } from "./useEvents.js";
import AuthCard from "./AuthCard.jsx";

async function api(path, data) {
  const r = await fetch(path, {
    method: data ? "POST" : "GET",
    headers: { "Content-Type": "application/json" },
    body: data ? JSON.stringify(data) : undefined,
  });
  return r.json();
}

export default function Home() {
  const [user, setUser] = useState(null);
  const [numQ, setNumQ] = useState(10);
  const [qTimeout, setQTimeout] = useState(20);
  const [partyCode, setPartyCode] = useState(null);
  const [live, setLive] = useState([]);
  const [joinCode, setJoinCode] = useState("");
  const [opponent, setOpponent] = useState("");
  const [incoming, setIncoming] = useState(null);
  const [notice, setNotice] = useState("");
  const [board, setBoard] = useState([]);

  useEffect(() => {
    api("/api/me")
      .then((d) => setUser(d.player?.name ?? null))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!user) return;
    const load = () => {
      api("/api/leaderboard").then((d) => setBoard(d.players ?? []));
      api("/api/rooms").then((d) => setLive(d.rooms ?? []));
    };
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [user]);

  useEvents({
    enabled: Boolean(user),
    onEvent: (ev) => {
      if (ev.type === "challenge") setIncoming(ev.from);
      if (ev.type === "declined") setNotice(`${ev.by} declined your duel`);
      if (ev.type === "duel-start") window.location.href = `/play?code=${ev.code}`;
    },
  });

  const logout = async () => {
    await api("/api/auth/logout", {});
    setUser(null);
  };

  const createParty = async () => {
    const d = await api("/api/party/create", { numQuestions: Number(numQ), questionMs: Number(qTimeout) * 1000 });
    if (d.code) setPartyCode(d.code);
    else setNotice(d.error || "error");
  };

  const joinParty = async () => {
    const d = await api("/api/party/join", { code: joinCode });
    if (d.code) window.location.href = `/play?code=${d.code}`;
    else setNotice(d.error || "error");
  };

  const challenge = async () => {
    if (!opponent) return;
    await api("/api/duel/challenge", { to: opponent });
    setNotice(`⚔️ Challenge sent to ${opponent}`);
  };

  const respond = async (accept) => {
    const from = incoming;
    setIncoming(null);
    await api("/api/duel/respond", { from, accept });
  };

  if (!user) {
    return (
      <main>
        <div style={{ maxWidth: 460, margin: "10vh auto" }}>
          <h1>🎉 Kuizz</h1>
          <p className="tagline">Party trivia on the TV. Duels with Elo. Sign in with your account, or create one.</p>
          <AuthCard onAuth={(p) => setUser(p.name)} />
          <p className="tagline">
            <a href="/gallery">🧪 Question gallery</a> — every question type, for testing.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main>
      <h1>🎉 Kuizz</h1>
      <p className="tagline">
        Signed in as <b>{user}</b> ·{" "}
        <button className="ghost" onClick={logout}>log out</button> ·{" "}
        <a href="/gallery">🧪 Question gallery</a>
      </p>

      {incoming && (
        <div className="card" style={{ borderColor: "var(--accent)", marginTop: 16 }}>
          ⚔️ <b>{incoming}</b> challenges you to a duel!
          <div className="row" style={{ marginTop: 10 }}>
            <button onClick={() => respond(true)}>Accept</button>
            <button className="danger" onClick={() => respond(false)}>Decline</button>
          </div>
        </div>
      )}

      <h2>Party mode — on the TV</h2>
      <div className="card">
        <div className="row">
          <select value={numQ} onChange={(e) => setNumQ(e.target.value)}>
            {[5, 10, 15, 20, 30].map((n) => <option key={n} value={n}>{n} questions</option>)}
          </select>
          <select value={qTimeout} onChange={(e) => setQTimeout(e.target.value)}>
            {[10, 15, 20, 30, 45, 60].map((s) => <option key={s} value={s}>{s}s per question</option>)}
          </select>
          <button onClick={createParty}>Create party</button>
          <input value={joinCode} onChange={(e) => setJoinCode(e.target.value.toUpperCase())} placeholder="CODE" maxLength={6} style={{ width: 110 }} />
          <button className="ghost" onClick={joinParty}>Join party</button>
        </div>
        {partyCode && (
          <div className="row">
            Room code: <span className="code-big">{partyCode}</span>
            <a href={`/tv?code=${partyCode}`} target="_blank" rel="noreferrer"><button className="ghost">📺 Open TV screen</button></a>
          </div>
        )}
      </div>

      <h2>Live parties</h2>
      <div className="card">
        {live.length === 0 && <p className="tagline">No live parties right now — create one!</p>}
        {live.map((r) => (
          <div key={r.code} className="room-item">
            <span className="code">{r.code}</span>
            <span className={`badge ${r.phase === "question" || r.phase === "paused" ? "live" : ""}`}>{r.phase}</span>
            <span>🎁 {r.host}</span>
            <span>👥 {r.players}</span>
            {r.phase !== "lobby" && <span className="tagline">Q{Math.max(1, r.qIndex + 1)}/{r.numQuestions}</span>}
            <span className="flex-spacer" />
            <button className="ghost" onClick={() => (window.location.href = `/play?code=${r.code}`)}>Join</button>
          </div>
        ))}
      </div>

      <h2>Duel mode — challenge a friend</h2>
      <div className="card">
        <div className="row">
          <input value={opponent} onChange={(e) => setOpponent(e.target.value)} placeholder="Opponent username" maxLength={20} />
          <button onClick={challenge}>⚔️ Challenge</button>
        </div>
        <div className="notice">{notice}</div>
      </div>

      <h2>Leaderboard (Elo)</h2>
      <div className="card">
        <table className="lb">
          <thead><tr><th>#</th><th>Player</th><th>Elo</th><th>W</th><th>L</th><th>D</th></tr></thead>
          <tbody>
            {board.map((p, i) => (
              <tr key={p.name}><td>{i + 1}</td><td>{p.name}{p.name === user ? " (you)" : ""}</td><td>{p.elo}</td><td>{p.wins}</td><td>{p.losses}</td><td>{p.draws}</td></tr>
            ))}
            {!board.length && <tr><td colSpan={6}>No players yet</td></tr>}
          </tbody>
        </table>
      </div>
    </main>
  );
}
