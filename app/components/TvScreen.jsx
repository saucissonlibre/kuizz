"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useRoomState } from "./useEvents.js";
import QuestionVisual from "./question/index.jsx";
import TimerBar from "./TimerBar.jsx";

async function api(path, data) {
  const r = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  return r.json();
}

export default function TvScreen() {
  const params = useSearchParams();
  const code = (params.get("code") || "").toUpperCase();
  const [me, setMe] = useState(null);
  const state = useRoomState(code);

  useEffect(() => {
    fetch("/api/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setMe(d?.player?.name ?? null))
      .catch(() => setMe(null));
  }, []);

  if (!code) return <main><p>Missing room code.</p></main>;
  if (!state) return <main className="tv"><h1>Kuizz</h1><p>Loading room {code}…</p></main>;

  const isHost = Boolean(me && state.host === me);

  return (
    <main className="tv">
      {state.phase === "lobby" && (
        <div className="question-wrap">
          <h1>🎉 Kuizz party</h1>
          <p>Join on your phone at <b>{typeof window !== "undefined" ? window.location.origin : ""}/play</b> with code</p>
          <div className="code-big">{state.code}</div>
          <div className="chips" style={{ justifyContent: "center" }}>
            {state.players.map((p) => (
              <span key={p.name} className={`chip ${p.theme ? "picked" : ""}`}>
                {p.name} {p.theme && p.theme !== "random" ? `· ${p.theme}` : p.theme === "random" ? "· 🎲" : "· …"}
              </span>
            ))}
          </div>
          {isHost && (
            <button onClick={() => api("/api/party/start", { code: state.code })} style={{ fontSize: "1.3rem", padding: "16px 28px" }}>
              ▶ Start ({state.numQuestions} questions)
            </button>
          )}
          {!isHost && (
            <p className="tagline">
              {me ? "Waiting for the host to start…" : "Sign in on this device as the host to control the party."}
            </p>
          )}
        </div>
      )}

      {(state.phase === "question" || state.phase === "reveal" || state.phase === "paused") && state.question && (
        <div className="question-wrap">
          <div className="owner-tag">
            Question {state.qIndex + 1}/{state.numQuestions}
            {state.question.owner ? ` · ${state.question.owner}'s pick (${state.question.theme})` : ` · ${state.question.theme}`}
          </div>
          <QuestionVisual
            type={state.question.type}
            visual={state.question.visual}
            autoplay
            stop={state.phase === "reveal" || state.paused}
          />
          <div className="prompt">{state.question.prompt}</div>
          <TimerBar deadline={state.question.deadline} total={state.question.total} paused={state.paused} />
          <div className="opts">
            {state.question.options.map((opt, i) => {
              let cls = `opt opt-${i % 4}`;
              if (state.question.answer !== undefined) {
                if (i === state.question.answer) cls += " correct";
                else cls += " dim";
              }
              return <div key={i} className={cls}>{opt}</div>;
            })}
          </div>
          {state.phase === "reveal" && state.question.source && (
            <p className="notice">🎵 {state.question.source}</p>
          )}
          {state.paused && <div className="paused-banner">⏸ Paused</div>}
          <p className="tagline">{state.question.answered.length}/{state.players.length} answered</p>
          {isHost && (
            <div className="row" style={{ justifyContent: "center", marginTop: 12 }}>
              {state.paused ? (
                <button onClick={() => api("/api/party/resume", { code: state.code })} style={{ fontSize: "1.3rem", padding: "16px 28px" }}>
                  ▶ Resume
                </button>
              ) : (
                <button className="ghost" onClick={() => api("/api/party/pause", { code: state.code })} style={{ fontSize: "1.1rem", padding: "12px 22px" }}>
                  ⏸ Pause
                </button>
              )}
              {state.phase === "reveal" && (
                <button onClick={() => api("/api/party/next", { code: state.code })} style={{ fontSize: "1.3rem", padding: "16px 28px" }}>
                  Next ▶
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {state.phase === "reveal" && state.results && (
        <div className="scoreboard">
          {state.players.map((p) => {
            const r = state.results[p.name];
            return (
              <div key={p.name} className="score-row">
                <span>{p.name}</span>
                <span>
                  {r && r.correct ? <span className="gain">+{r.gained} ✅</span> : r && r.answered ? <span className="miss">✗</span> : <span className="miss">no answer</span>}
                  {" · "}<b>{p.score}</b>
                </span>
              </div>
            );
          })}
        </div>
      )}

      {state.phase === "ended" && state.final && (
        <div className="podium">
          <h1>{state.mode === "duel" ? "⚔️ Duel over" : "🏁 Game over"}</h1>
          <div className="winner">🏆 {state.final.winner}</div>
          {state.final.elo && (
            <div className="chips" style={{ justifyContent: "center" }}>
              {Object.entries(state.final.elo).map(([n, e]) => (
                <span key={n} className="chip">{n}: {e.elo} ({e.delta >= 0 ? `+${e.delta}` : e.delta})</span>
              ))}
            </div>
          )}
          <div className="scoreboard">
            {state.final.ranking.map((r, i) => (
              <div key={r.name} className="score-row">
                <span>{i + 1}. {r.name}</span>
                <b>{r.score}</b>
              </div>
            ))}
          </div>
        </div>
      )}
    </main>
  );
}
