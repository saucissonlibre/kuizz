"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useRoomState } from "./useEvents.js";
import useWakeLock from "./useWakeLock.js";
import QuestionVisual from "./question/index.jsx";
import { unlockAudioElement } from "./question/AudioVisual.jsx";
import TimerBar from "./TimerBar.jsx";
import Header from "./Header.jsx";
import Podium from "./Podium.jsx";
import Standings from "./Standings.jsx";
import Waveform from "./question/Waveform.jsx";
import Highlights from "./Highlights.jsx";
import { podiumEntries } from "./podium-entries.js";
import { useJingle } from "./useJingle.js";
import { NOISY_TYPES, levelsLabel } from "../../lib/questions/types.js";
import { BASE, BOTH_BONUS, REVEAL_SPEED } from "../../lib/game/points.js";
import TeamBoard from "./TeamBoard.jsx";
import WeakestTv from "./WeakestTv.jsx";
import JoinQrCode from "./JoinQrCode.jsx";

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

function answerLabel(question) {
  return question.answerText ?? question.options?.[question.answer] ?? "";
}

const SOURCE_ICONS = { audio: "🎵", sound: "🎵", video: "🎬" };
const LETTERS = ["A", "B", "C", "D"];

export default function TvScreen() {
  const params = useSearchParams();
  const code = (params.get("code") || "").toUpperCase();
  const tvAudio = useRef(null);
  const [me, setMe] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [origin, setOrigin] = useState("");
  const [themes, setThemes] = useState([]);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const { state, error: roomError, connected } = useRoomState(code);
  const asked = state?.weakest?.question ?? state?.question;
  const jingle = useJingle({
    playing: state?.phase === "question" && !NOISY_TYPES.includes(asked?.type),
    question: asked?.id ?? state?.qIndex,
    deadline: state?.weakest?.deadline ?? asked?.deadline,
  });
  useWakeLock(Boolean(state && state.phase !== "lobby" && state.phase !== "ended"));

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

  if (!code) return <main><p>Lien de partie incomplet.</p></main>;
  if (!state) {
    return (
      <main className="tv">
        <Header />
        <p className={roomError ? "notice" : "tagline"} role={roomError ? "alert" : undefined}>
          {roomError || "Chargement de la partie…"}
        </p>
        {roomError && <a className="button ghost" href="/">Retour à l'accueil</a>}
      </main>
    );
  }

  const isHost = Boolean(me && state.host === me);
  const canControl = isHost && state.mode !== "duel";
  const themeName = (id) => themes.find((t) => t.id === id)?.name ?? id;
  const themeIcon = (id) => themes.find((t) => t.id === id)?.icon ?? "";
  const ready = state.players.filter((p) => p.theme).length;

  const weakest = state.mode === "weakest";
  const teamOf = (name) => state.teams?.find((team) => team.players.includes(name));

  const startParty = () => {
    if (ready < state.players.length && !window.confirm("Tous les thèmes ne sont pas choisis. Attribuer les thèmes manquants aléatoirement ?")) return;
    run("start", async () => {
      const unlocked = await unlockAudioElement(tvAudio.current);
      if (!unlocked) setNotice("🔊 Lecture automatique bloquée : utilise « Réessayer » sur l’extrait.");
      await api("/api/party/start", { code: state.code });
    });
  };

  const cancelParty = () => {
    if (!window.confirm("Fermer cette soirée pour tous les joueurs ?")) return;
    run("cancel", () => api("/api/party/leave", { code: state.code }));
  };

  const endParty = () => {
    if (!window.confirm("Terminer la partie maintenant ? Le classement final s'affichera.")) return;
    run("end", () => api("/api/party/end", { code: state.code }));
  };

  const kickPlayer = (name) => {
    if (!window.confirm(`Expulser ${name} de la partie ?`)) return;
    run(`kick-${name}`, () => api("/api/party/kick", { code: state.code, username: name }));
  };

  const hostPlayerControls = canControl && state.players.length > 1 ? (
    <details className="host-players">
      <summary>Gérer les joueurs</summary>
      {state.players.filter((p) => p.name !== me).map((p) => (
        <div className="host-player-row" key={p.name}>
          <span>{p.name}{weakest ? "" : ` · ${p.score} points`}</span>
          <button className="ghost kick-button" onClick={() => kickPlayer(p.name)} disabled={Boolean(busy)}>Expulser</button>
        </div>
      ))}
    </details>
  ) : null;

  const hostButtonList = (
    <>
      <button className="ghost" onClick={jingle.toggle} aria-pressed={jingle.on}>
        {jingle.on ? "🎶 Jingle activé" : "🔇 Activer le jingle"}
      </button>
      {canControl && (
        <>
          {state.paused ? (
            <button onClick={() => run("resume", () => api("/api/party/resume", { code: state.code }))} disabled={Boolean(busy)}>
              ▶ Reprendre
            </button>
          ) : (
            <button className="ghost" onClick={() => run("pause", () => api("/api/party/pause", { code: state.code }))} disabled={Boolean(busy)}>
              ⏸ Pause
            </button>
          )}
          <button className="ghost" onClick={endParty} disabled={Boolean(busy)}>
            Terminer la partie
          </button>
          {(state.phase === "reveal" || weakest) && !state.paused && (
            <button onClick={() => run("next", () => api("/api/party/next", { code: state.code }))} disabled={Boolean(busy)}>
              {weakest && state.phase === "question" ? "Passer la question ▶" : "Suivant ▶"}
            </button>
          )}
        </>
      )}
    </>
  );

  const q = state.question;
  const inQuestion = (state.phase === "question" || state.phase === "reveal" || state.phase === "paused") && Boolean(q);
  const revealed = inQuestion && q.answer !== undefined;
  const respondentsOf = (test) => Object.entries(state.results ?? {}).filter(([, r]) => test(r)).map(([name]) => name);

  return (
    <main className={`tv stack ${inQuestion || state.weakest ? "fit" : ""}`}>
      <audio ref={tvAudio} preload="auto" />
      <Header>
        {state.phase === "lobby" && (
          <>
            <span className="pill">{weakest ? "🔗 Le maillon faible" : `${state.numQuestions} questions`}</span>
            <span className="pill">Niveau : {levelsLabel(state.levels)}</span>
            {state.killer && <span className="pill">Mode Killer : -50 pts par erreur</span>}
          </>
        )}
        {inQuestion && (
          <>
            <span className="pill">Question {state.qIndex + 1} / {state.numQuestions}</span>
            {state.killer && <span className="pill">Mode Killer : -50 pts par erreur</span>}
            <span className="pill">
              {themeIcon(q.theme)} {themeName(q.theme)}
              {q.owner ? ` · choix de ${q.owner}` : ""}
            </span>
            {revealed && <span className="pill lime">Réponse</span>}
          </>
        )}
      </Header>
      {!connected && <p className="notice" role="status">Reconnexion au direct…</p>}
      {roomError && state && <p className="notice" role="status">{roomError}</p>}
      <div className="notice" role="status" aria-live="polite">{notice}</div>

      {state.phase === "lobby" && (
        <div className="stack center">
          <h2 className="title-l">{state.mode === "duel" ? "⚔️ Préparez votre duel" : weakest ? "Chacun choisit un thème… pour les autres" : "Chacun choisit son thème"}</h2>
          {state.mode !== "duel" ? (
            <div className="join-panel">
              {origin && <JoinQrCode value={`${origin}/play?code=${state.code}`} />}
              <div>
                <p className="lead">Scanne ce QR code avec ton téléphone pour rejoindre la partie.</p>
                <p className="join-url small">{origin}/play?code={state.code}</p>
                <p className="small">Tu peux aussi ouvrir « Parties en cours » sur ta page d’accueil.</p>
              </div>
            </div>
          ) : (
            <p className="lead">Les deux joueurs préparent leur duel sur leur téléphone.</p>
          )}
          <ul className="player-cards">
            {state.players.map((p) => (
              <li key={p.name} className="card">
                <span className="player-icon" aria-hidden="true">{p.theme === "random" ? "🎲" : p.theme ? themeIcon(p.theme) : "…"}</span>
                <span className="player-name">{teamOf(p.name)?.icon} {p.name}</span>
                <b>{p.theme === "random" ? "Aléatoire" : p.theme ? themeName(p.theme) : "Choisit…"}</b>
              </li>
            ))}
          </ul>
          {state.teams && <TeamBoard teams={state.teams} />}
          {state.teams && canControl && (
            <button className="ghost self-center" onClick={() => run("mix", () => api("/api/party/mix-teams", { code: state.code }))} disabled={Boolean(busy)}>
              🎲 Mélanger les équipes
            </button>
          )}
          {weakest && (
            <p className="lead">
              Chacun son tour, faites monter la chaîne de gains. Avant de répondre, dites « banque » pour la mettre à l’abri. À la fin de chaque manche, le groupe élimine quelqu’un… qui peut revenir avec une minute sans faute. À partir de 3 joueurs.
            </p>
          )}
          {state.mode !== "duel" && <p>{ready}/{state.players.length} thèmes choisis</p>}
          {hostPlayerControls}
          {canControl && (
            <div className="row end">
              <button className="ghost" onClick={cancelParty} disabled={Boolean(busy)}>Annuler la soirée</button>
              <button onClick={startParty} disabled={Boolean(busy)}>Lancer la partie ▶</button>
            </div>
          )}
          {!canControl && (
            <p>
              {authLoading
                ? "Vérification du compte hôte…"
                : me
                  ? "En attente du lancement par l'hôte…"
                  : "Connecte-toi sur cet appareil en tant qu'hôte pour piloter la soirée."}
            </p>
          )}
        </div>
      )}

      {state.weakest && (
        <>
          <WeakestTv state={state} audioRef={tvAudio} themeLabel={(id) => `${themeIcon(id)} ${themeName(id)}`} />
          <div className="row">{hostPlayerControls}<span className="flex-spacer" />{hostButtonList}</div>
        </>
      )}

      {inQuestion && (
        <div className="question-wrap stack">
          <QuestionVisual
            type={q.type}
            visual={q.visual}
            autoplay
            externalAudioRef={tvAudio}
            stop={state.phase === "reveal" || state.paused}
            paused={state.paused}
          />
          <div className="prompt">{q.prompt}</div>
          {!revealed && q.revealing && <p className="lead center">⚡ Jusqu’à {BASE + REVEAL_SPEED} points pour les plus rapides</p>}
          {revealed && <p className="answer-intro">La réponse est...</p>}
          {!revealed && (q.type === "audio" || q.type === "sound") && (
            <section className="card">
              <Waveform playing={!state.paused} />
            </section>
          )}
          {!revealed && (
            <TimerBar deadline={q.deadline} total={q.total} paused={state.paused} remaining={q.remaining} />
          )}
          {q.freeText ? (
            revealed ? (
              <>
                <section className="card center">
                  <span className="small">C’était</span>
                  <strong className="title-l">{answerLabel(q)}</strong>
                </section>
                <div className="columns">
                  <section className="found">
                    <h3>✓ Trouvé</h3>
                    <div className="respondents">
                      {respondentsOf((r) => r.correct).map((name) => (
                        <span key={name} className="pill answer-pill">{name}{state.results[name].both ? " 🎤🎵" : ""} <span className="gain">+{state.results[name].gained}</span></span>
                      ))}
                    </div>
                  </section>
                  <section className="card">
                    <h3>✗ Pas trouvé</h3>
                    <div className="respondents">
                      {respondentsOf((r) => !r.correct).map((name) => (
                        <span key={name} className="pill">
                          {name}{state.results[name].passed ? " 🤷" : ""}
                          {state.results[name].gained !== 0 && <span className="gain"> {state.results[name].gained}</span>}
                        </span>
                      ))}
                    </div>
                  </section>
                </div>
              </>
            ) : (
              <p className="lead center">Tape l’artiste ou le titre sur ton téléphone. Les deux : +{BOTH_BONUS} points !</p>
            )
          ) : (
            <div className="opts">
              {q.options.map((opt, i) => {
                let cls = `opt opt-${i % 4}`;
                if (revealed) cls += i === q.answer ? " correct" : " dim";
                const respondents = revealed ? respondentsOf((r) => r.answered && r.answer === i) : [];
                return (
                  <div key={i} className={cls}>
                    <span><span className="opt-letter" aria-hidden="true">{LETTERS[i]}</span>{opt}</span>
                    {respondents.length > 0 && (
                      <span className="respondents" role="group" aria-label={`Joueurs ayant choisi ${opt}`}>
                        {respondents.map((name) => (
                          <span key={name} className={`pill ${i === q.answer ? "answer-pill" : ""}`}>
                            {name}
                            {state.results[name].gained !== 0 && (
                              <span className="gain">
                                {state.results[name].gained > 0 ? ` +${state.results[name].gained}` : ` ${state.results[name].gained}`}
                              </span>
                            )}
                          </span>
                        ))}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          {revealed && !q.freeText && (state.killer || state.teams) && (
            <div className="respondents">
              {respondentsOf((r) => r.passed || !r.answered).map((name) => (
                <span key={name} className="pill">
                  {name} : {state.results[name].passed ? "🤷 je ne sais pas" : "pas de réponse"}
                  {state.results[name].gained !== 0 && <span className="gain"> {state.results[name].gained}</span>}
                </span>
              ))}
            </div>
          )}
          {revealed && q.source && (
            <p className="notice">{SOURCE_ICONS[q.type] ?? "📷"} {q.source}</p>
          )}
          {state.paused && <div className="paused-banner">⏸ Pause</div>}
          <div className="row">
            {hostPlayerControls}
            <p>{q.answered.length}/{state.players.length} ont répondu</p>
            <span className="flex-spacer" />
            {hostButtonList}
          </div>
        </div>
      )}

      {state.phase === "reveal" && state.results && (
        <>
          {state.teams && <TeamBoard teams={state.teams.filter((t) => t.players.length)} results={state.results} />}
          <Standings players={state.ranking ?? state.players} results={state.results} horizontal />
        </>
      )}

      {state.phase === "ended" && state.final && (
        <div className="stack center">
          <h2 className="title-xl">{state.mode === "duel" ? "⚔️ Fin du duel" : "🏁 Fin de partie"}</h2>
          <p className="title-l">
            {state.final.draw ? `🤝 Égalité : ${state.final.winners.join(" et ")}` : `🏆 ${state.final.winner ?? "Partie terminée"}`}
          </p>
          {weakest && <p className="lead">{state.final.winner ? `${state.final.winner} repart avec la cagnotte : ${state.final.pot} €` : `Cagnotte : ${state.final.pot} €`}</p>}
          <Podium entries={podiumEntries(state)} />
          {state.final.eloPending && <p>Mise à jour du classement Elo…</p>}
          {state.final.eloError && <p className="notice">❌ Le classement Elo n'a pas pu être enregistré.</p>}
          {state.final.elo && (
            <div className="chips center-chips">
              {Object.entries(state.final.elo).map(([name, e]) => (
                <span key={name} className="pill">{name}: {e.elo} ({e.delta >= 0 ? `+${e.delta}` : e.delta})</span>
              ))}
            </div>
          )}
          {state.final.teams && <TeamBoard teams={state.final.teams} />}
          {!weakest && <Standings players={state.final.ranking} />}
          <Highlights final={state.final} />
          <a className="button ghost self-center" href="/">Retour à l'accueil</a>
        </div>
      )}
    </main>
  );
}
