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
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || `Erreur ${r.status}`);
  return d;
}

export default function TvScreen() {
  const params = useSearchParams();
  const code = (params.get("code") || "").toUpperCase();
  const [me, setMe] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [origin, setOrigin] = useState("");
  const [themes, setThemes] = useState([]);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const { state, error: roomError, connected } = useRoomState(code);

  const run = async (key, action) => {
    if (busy) return;
    setBusy(key);
    setNotice("");
    try {
      await action();
    } catch (error) {
      setNotice(`❌ ${error.message || "Impossible de joindre le serveur"}`);
    } finally {
      setBusy("");
    }
  };

  useEffect(() => {
    setOrigin(window.location.origin);
    api("/api/me")
      .then((d) => setMe(d.player?.name ?? null))
      .catch(() => setMe(null))
      .finally(() => setAuthLoading(false));
    api("/api/themes").then((d) => setThemes(d.themes ?? [])).catch(() => {});
  }, []);

  if (!code) return <main><p>Code de salle manquant.</p></main>;
  if (!state) {
    return (
      <main className="tv">
        <h1>Kuizz</h1>
        <p className={roomError ? "notice" : "tagline"} role={roomError ? "alert" : undefined}>
          {roomError || `Chargement de la salle ${code}…`}
        </p>
        {roomError && <a className="button ghost" href="/">Retour à l'accueil</a>}
      </main>
    );
  }

  const isHost = Boolean(me && state.host === me);
  const canControl = isHost && state.mode === "party";
  const themeName = (id) => themes.find((t) => t.id === id)?.name ?? id;
  const themeIcon = (id) => themes.find((t) => t.id === id)?.icon ?? "";
  const ready = state.players.filter((p) => p.theme).length;

  const startParty = () => {
    if (ready < state.players.length && !window.confirm("Tous les thèmes ne sont pas choisis. Attribuer les thèmes manquants aléatoirement ?")) return;
    run("start", () => api("/api/party/start", { code: state.code }));
  };

  const cancelParty = () => {
    if (!window.confirm("Fermer cette soirée pour tous les joueurs ?")) return;
    run("cancel", () => api("/api/party/leave", { code: state.code }));
  };

  return (
    <main className="tv">
      {!connected && <p className="notice" role="status">Reconnexion au direct…</p>}
      {roomError && state && <p className="notice" role="status">{roomError}</p>}
      <div className="notice" role="status" aria-live="polite">{notice}</div>

      {state.phase === "lobby" && (
        <div className="question-wrap">
          <h1>{state.mode === "duel" ? "⚔️ Duel Kuizz" : "🎉 Soirée Kuizz"}</h1>
          {state.mode === "party" ? (
            <p>Rejoins sur ton téléphone via <b>{origin}/play</b> avec le code</p>
          ) : (
            <p>Les deux joueurs préparent leur duel sur leur téléphone.</p>
          )}
          <div className="code-big">{state.code}</div>
          <div className="chips" style={{ justifyContent: "center" }}>
            {state.players.map((p) => (
              <span key={p.name} className={`chip ${p.theme ? "picked" : ""}`}>
                {p.name} {p.theme && p.theme !== "random" ? `· ${themeIcon(p.theme)} ${themeName(p.theme)}` : p.theme === "random" ? "· 🎲" : "· …"}
              </span>
            ))}
          </div>
          {state.mode === "party" && <p className="tagline">{ready}/{state.players.length} thèmes choisis</p>}
          {canControl && state.phase === "lobby" && (
            <div className="row" style={{ justifyContent: "center" }}>
              <button onClick={startParty} disabled={Boolean(busy)} style={{ fontSize: "1.3rem", padding: "16px 28px" }}>
                ▶ Lancer ({state.numQuestions} questions)
              </button>
              <button className="ghost" onClick={cancelParty} disabled={Boolean(busy)}>Annuler la soirée</button>
            </div>
          )}
          {!canControl && (
            <p className="tagline">
              {authLoading
                ? "Vérification du compte hôte…"
                : me
                  ? "En attente du lancement par l'hôte…"
                  : "Connecte-toi sur cet appareil en tant qu'hôte pour piloter la soirée."}
            </p>
          )}
        </div>
      )}

      {(state.phase === "question" || state.phase === "reveal" || state.phase === "paused") && state.question && (
        <div className="question-wrap">
          <div className="owner-tag">
            Question {state.qIndex + 1}/{state.numQuestions}
            {state.question.owner
              ? ` · choix de ${state.question.owner} (${themeName(state.question.theme)})`
              : ` · ${themeName(state.question.theme)}`}
          </div>
          <QuestionVisual
            type={state.question.type}
            visual={state.question.visual}
            autoplay
            stop={state.phase === "reveal" || state.paused}
            paused={state.paused}
          />
          <div className="prompt">{state.question.prompt}</div>
          <TimerBar
            deadline={state.question.deadline}
            total={state.question.total}
            paused={state.paused}
            remaining={state.question.remaining}
          />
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
          {state.question.answer !== undefined && (
            <p className="notice" role="status">
              ✅ La bonne réponse était <strong>{state.question.options[state.question.answer]}</strong>
            </p>
          )}
          {state.question.answer !== undefined && state.question.source && (
            <p className="notice">🎵 {state.question.source}</p>
          )}
          {state.phase === "question" && state.question.answered.length === state.players.length && (
            <p className="tagline">Tous ont répondu ! La correction s'affichera à la fin du temps.</p>
          )}
          {state.paused && <div className="paused-banner">⏸ Pause</div>}
          <p className="tagline">{state.question.answered.length}/{state.players.length} ont répondu</p>
          {canControl && (
            <div className="row" style={{ justifyContent: "center", marginTop: 12 }}>
              {state.paused ? (
                <button onClick={() => run("resume", () => api("/api/party/resume", { code: state.code }))} disabled={Boolean(busy)} style={{ fontSize: "1.3rem", padding: "16px 28px" }}>
                  ▶ Reprendre
                </button>
              ) : (
                <button className="ghost" onClick={() => run("pause", () => api("/api/party/pause", { code: state.code }))} disabled={Boolean(busy)} style={{ fontSize: "1.1rem", padding: "12px 22px" }}>
                  ⏸ Pause
                </button>
              )}
              {state.phase === "reveal" && (
                <button onClick={() => run("next", () => api("/api/party/next", { code: state.code }))} disabled={Boolean(busy)} style={{ fontSize: "1.3rem", padding: "16px 28px" }}>
                  Suivant ▶
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {(state.phase === "reveal" || state.paused) && state.results && (
        <div className="scoreboard">
          {state.players.map((p) => {
            const r = state.results[p.name];
            return (
              <div key={p.name} className="score-row">
                <span>{p.name}</span>
                <span>
                  {r && r.correct ? <span className="gain">+{r.gained} ✅</span> : r && r.answered ? <span className="miss">✗</span> : <span className="miss">pas de réponse</span>}
                  {" · "}<b>{p.score}</b>
                </span>
              </div>
            );
          })}
        </div>
      )}

      {state.phase === "ended" && state.final && (
        <div className="podium">
          <h1>{state.mode === "duel" ? "⚔️ Fin du duel" : "🏁 Fin de partie"}</h1>
          <div className="winner">
            {state.final.draw ? `🤝 Égalité : ${state.final.winners.join(" et ")}` : `🏆 ${state.final.winner ?? "Partie terminée"}`}
          </div>
          {state.final.eloPending && <p className="tagline">Mise à jour du classement Elo…</p>}
          {state.final.eloError && <p className="notice">❌ Le classement Elo n'a pas pu être enregistré.</p>}
          {state.final.elo && (
            <div className="chips" style={{ justifyContent: "center" }}>
              {Object.entries(state.final.elo).map(([name, e]) => (
                <span key={name} className="chip">{name}: {e.elo} ({e.delta >= 0 ? `+${e.delta}` : e.delta})</span>
              ))}
            </div>
          )}
          <div className="scoreboard">
            {state.final.ranking.map((r, i) => (
              <div key={r.name} className="score-row">
                <span>{r.rank ?? i + 1}. {r.name}</span>
                <b>{r.score}</b>
              </div>
            ))}
          </div>
          <p><a className="button ghost" href="/">Retour à l'accueil</a></p>
        </div>
      )}
    </main>
  );
}
