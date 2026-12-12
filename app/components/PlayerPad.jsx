"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useRoomState } from "./useEvents.js";
import QuestionVisual from "./question/index.jsx";
import TimerBar from "./TimerBar.jsx";
import AuthCard from "./AuthCard.jsx";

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
  const [themes, setThemes] = useState([]);
  const [picked, setPicked] = useState(null);
  const state = useRoomState(code);

  useEffect(() => {
    api("/api/me")
      .then((d) => setUser(d.player?.name ?? null))
      .catch(() => {});
    api("/api/themes").then((d) => setThemes(d.themes ?? []));
  }, []);

  useEffect(() => {
    if (state) {
      const me = state.players.find((p) => p.name === user);
      if (me) setPicked(me.theme);
    }
  }, [state, user]);

  useEffect(() => {
    if (!user || !state || state.phase !== "lobby" || state.mode !== "party") return;
    if (state.players.some((p) => p.name === user)) return;
    api("/api/party/join", { code });
  }, [user, state, code]);

  if (!code) return <main><p>Missing room code.</p></main>;

  if (!user) {
    return (
      <main>
        <div style={{ maxWidth: 420, margin: "8vh auto" }}>
          <h1 style={{ fontSize: "1.6rem" }}>🎮 Join {code}</h1>
          <p className="tagline">Sign in with your account to play this room.</p>
          <AuthCard onAuth={(p) => setUser(p.name)} />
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

      {state.phase === "lobby" && (
        <div className="card">
          <h2>
            {state.mode === "duel"
              ? `⚔️ Duel${state.players.find((p) => p.name !== user) ? ` vs ${state.players.find((p) => p.name !== user).name}` : ""}`
              : `Pick your theme ${me?.theme ? "" : "(or random)"}`}
          </h2>
          {!me && <p className="tagline">Joining room…</p>}
          <div className="theme-grid">
            {themes.map((t) => (
              <button
                key={t.id}
                className={`theme-btn ${picked === t.id ? "picked" : ""}`}
                onClick={async () => { await api("/api/party/pick-theme", { code, theme: t.id }); setPicked(t.id); }}
              >
                <span className="icon">{t.icon}</span>
                {t.name}
              </button>
            ))}
            <button
              className={`theme-btn ${picked === "random" ? "picked" : ""}`}
              onClick={async () => { await api("/api/party/pick-theme", { code, theme: "random" }); setPicked("random"); }}
            >
              <span className="icon">🎲</span>
              Random
            </button>
          </div>
          {state.mode === "duel" ? (
            <div className="row" style={{ marginTop: 12 }}>
              <button onClick={() => api("/api/duel/start", { code })}>⚔️ Start the duel</button>
              <span className="tagline">Each player answers {Math.ceil(state.numQuestions / 2)} questions from their theme.</span>
            </div>
          ) : (
            <p className="tagline">Waiting for the host to start…</p>
          )}
        </div>
      )}

      {(state.phase === "question" || state.phase === "reveal" || state.phase === "paused") && q && (
        <div className="card question-wrap">
          <div className="owner-tag">{q.owner ? `${q.owner}'s question` : q.theme} · {state.qIndex + 1}/{state.numQuestions}</div>
          <QuestionVisual
            type={q.type}
            visual={q.visual}
            silent={state.mode === "party"}
            autoplay={state.mode === "duel"}
            stop={state.phase === "reveal" || state.paused}
          />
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
                  onClick={() => api("/api/answer", { code, answer: i })}
                >
                  {opt}
                </button>
              );
            })}
          </div>
          {state.phase === "question" && myAnswered && <p className="notice">Answer locked in ✅</p>}
          {state.phase === "reveal" && state.results && (
            <p className="notice">
              {state.results[user]?.correct
                ? `Correct! +${state.results[user].gained}`
                : state.results[user]?.answered
                  ? "Wrong 😅"
                  : "No answer ⏱️"}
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
