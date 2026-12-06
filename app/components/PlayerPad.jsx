"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useRoomState } from "./useEvents.js";
import QuestionVisual from "./question/index.jsx";
import TimerBar from "./TimerBar.jsx";

async function api(path, data) {
  const r = await fetch(path, {
    method: data ? "POST" : "GET",
    headers: { "Content-Type": "application/json" },
    body: data ? JSON.stringify(data) : undefined,
  });
  return r.json();
}

export default function PlayerPad() {
  const params = useSearchParams();
  const code = (params.get("code") || "").toUpperCase();
  const [user, setUser] = useState(null);
  const [name, setName] = useState("");
  const [themes, setThemes] = useState([]);
  const [picked, setPicked] = useState(null);
  const [notice, setNotice] = useState("");
  const state = useRoomState(code, user);

  useEffect(() => {
    const u = localStorage.getItem("kuizz_user");
    if (u) setUser(u);
    api("/api/themes").then((d) => setThemes(d.themes ?? []));
  }, []);

  useEffect(() => {
    if (state) {
      const me = state.players.find((p) => p.name === user);
      if (me) setPicked(me.theme);
    }
  }, [state, user]);

  if (!code) return <main><p>Missing room code.</p></main>;

  const register = async () => {
    const d = await api("/api/register", { username: name });
    if (d.player) {
      setUser(d.player.name);
      localStorage.setItem("kuizz_user", d.player.name);
      if (state?.phase === "lobby") await api("/api/party/join", { code, username: d.player.name });
    } else setNotice(d.error || "error");
  };

  if (!user) {
    return (
      <main>
        <div className="card" style={{ maxWidth: 420, margin: "8vh auto" }}>
          <h1>🎮 Join {code}</h1>
          <div className="row">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your username" maxLength={20} />
            <button onClick={register}>Join</button>
          </div>
          <div className="notice">{notice}</div>
        </div>
      </main>
    );
  }

  if (!state) return <main><p>Loading…</p></main>;

  const me = state.players.find((p) => p.name === user);
  const q = state.question;
  const myAnswered = q && q.answered.includes(user);

  return (
    <main>
      <h1 style={{ fontSize: "1.6rem" }}>🎮 {state.code} · {user}</h1>

      {state.phase === "lobby" && state.mode === "party" && (
        <div className="card">
          <h2>Pick your theme {me?.theme ? "" : "(or random)"}</h2>
          {!me && <p className="tagline">Joining room…</p>}
          <div className="theme-grid">
            {themes.map((t) => (
              <button
                key={t.id}
                className={`theme-btn ${picked === t.id ? "picked" : ""}`}
                onClick={async () => { await api("/api/party/pick-theme", { code, username: user, theme: t.id }); setPicked(t.id); }}
              >
                <span className="icon">{t.icon}</span>
                {t.name}
              </button>
            ))}
            <button
              className={`theme-btn ${picked === "random" ? "picked" : ""}`}
              onClick={async () => { await api("/api/party/pick-theme", { code, username: user, theme: "random" }); setPicked("random"); }}
            >
              <span className="icon">🎲</span>
              Random
            </button>
          </div>
          <p className="tagline">Waiting for the host to start…</p>
        </div>
      )}

      {state.phase === "lobby" && state.mode === "duel" && <p>⚔️ Duel starting…</p>}

      {(state.phase === "question" || state.phase === "reveal" || state.phase === "paused") && q && (
        <div className="card question-wrap">
          <div className="owner-tag">{q.owner ? `${q.owner}'s question` : q.theme} · {state.qIndex + 1}/{state.numQuestions}</div>
          <QuestionVisual type={q.type} visual={q.visual} />
          <div className="prompt">{q.prompt}</div>
          <TimerBar deadline={q.deadline} total={q.total} paused={state.paused} />
          {state.paused && <p className="notice">⏸ Paused by the host…</p>}
          <div className="opts">
            {q.options.map((opt, i) => {
              let cls = `opt opt-${i % 4}`;
              if (q.answer !== undefined) {
                if (i === q.answer) cls += " correct";
                else if (myAnswered) cls += " dim";
              }
              return (
                <button
                  key={i}
                  className={cls}
                  disabled={state.phase !== "question" || myAnswered}
                  onClick={() => api("/api/answer", { code, username: user, answer: i })}
                >
                  {opt}
                </button>
              );
            })}
          </div>
          {state.phase === "question" && myAnswered && <p className="notice">Answer locked in ✅</p>}
          {state.phase === "reveal" && state.results && (
            <p className="notice">
              {state.results[user]?.correct ? `Correct! +${state.results[user].gained}` : "Wrong 😅"}
            </p>
          )}
        </div>
      )}

      {state.phase === "ended" && state.final && (
        <div className="card">
          <h2>{state.mode === "duel" ? "⚔️ Duel result" : "🏁 Final scores"}</h2>
          {state.final.elo && (
            <div className="chips">
              {Object.entries(state.final.elo).map(([n, e]) => (
                <span key={n} className="chip">{n}: {e.elo} ({e.delta >= 0 ? `+${e.delta}` : e.delta})</span>
              ))}
            </div>
          )}
          <div className="scoreboard">
            {state.final.ranking.map((r, i) => (
              <div key={r.name} className={`score-row ${r.name === user ? "me" : ""}`}>
                <span>{i + 1}. {r.name}</span>
                <b>{r.score}</b>
              </div>
            ))}
          </div>
          <div className="row" style={{ marginTop: 16 }}>
            <a href="/"><button className="ghost">Back home</button></a>
          </div>
        </div>
      )}
    </main>
  );
}
