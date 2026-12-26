"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useRoomState } from "./useEvents.js";
import useWakeLock from "./useWakeLock.js";
import QuestionVisual from "./question/index.jsx";
import TimerBar from "./TimerBar.jsx";
import AuthCard from "./AuthCard.jsx";
import Header from "./Header.jsx";
import Podium from "./Podium.jsx";
import Standings from "./Standings.jsx";
import Highlights from "./Highlights.jsx";
import TeamBoard from "./TeamBoard.jsx";
import WeakestPad from "./WeakestPad.jsx";
import { podiumEntries } from "./podium-entries.js";
import { levelsLabel } from "../../lib/questions/types.js";
import { YOUR_TURN, buzz } from "./buzz.js";
import { PASS_ANSWER } from "../../lib/game/pass.js";
import { ANSWER_SEPARATOR, BASE, BOTH_BONUS, REVEAL_SPEED } from "../../lib/game/points.js";

const SOURCE_ICONS = { audio: "🎵", sound: "🎵", video: "🎬" };
const SOURCE_TYPES = ["image", "audio", "sound", "video"];
const TV_HINTS = {
  audio: "📺 Écoute l'extrait sur la TV",
  sound: "📺 Écoute le son sur la TV",
  image: "📺 L'image s'affiche sur la TV",
  video: "📺 Regarde la vidéo sur la TV",
};
const LETTERS = ["A", "B", "C", "D"];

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

export default function PlayerPad() {
  const params = useSearchParams();
  const code = (params.get("code") || "").toUpperCase();
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [themes, setThemes] = useState([]);
  const [picked, setPicked] = useState(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [artist, setArtist] = useState("");
  const [title, setTitle] = useState("");
  const [choice, setChoice] = useState(null);
  const [animating, setAnimating] = useState(false);
  const { state, error: roomError, connected } = useRoomState(code);
  const me = state?.players.find((p) => p.name === user);
  const joined = Boolean(me);
  const kicked = Boolean(state?.kicked?.includes(user));
  const phase = state?.phase;
  const mode = state?.mode;
  useWakeLock(Boolean(user && state && !kicked && phase !== "lobby" && phase !== "ended"));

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
    api("/api/me")
      .then((d) => setUser(d.player?.name ?? null))
      .catch(() => setUser(null))
      .finally(() => setAuthLoading(false));
    api("/api/themes").then((d) => setThemes(d.themes ?? [])).catch(() => setNotice("Impossible de charger les thèmes"));
  }, []);

  useEffect(() => {
    if (state) {
      const current = state.players.find((p) => p.name === user);
      if (current) setPicked(current.theme);
    }
  }, [state, user]);

  // A new question is everybody's turn. The « Maillon faible » has its own turns.
  const askedIndex = phase === "question" && state?.question && state.players.some((p) => p.name === user) ? state.qIndex : null;
  useEffect(() => {
    if (askedIndex !== null) buzz(YOUR_TURN);
  }, [askedIndex]);

  useEffect(() => {
    setArtist("");
    setTitle("");
    setChoice(null);
  }, [state?.qIndex, state?.question?.visual]);

  useEffect(() => {
    if (!user || phase !== "lobby" || mode === "duel" || joined || kicked) return;
    let cancelled = false;
    api("/api/party/join", { code }).catch((error) => {
      if (!cancelled) setNotice(`❌ ${error.message}`);
    });
    return () => {
      cancelled = true;
    };
  }, [user, phase, mode, code, joined, kicked]);

  if (!code) return <main><p>Lien de partie incomplet.</p></main>;
  if (authLoading) return <main><p className="tagline">Chargement…</p></main>;

  if (!user) {
    return (
      <main className="auth-page">
        <Header />
        <h2 className="title-l center">Prépare-toi à jouer</h2>
        <p className="lead">Connecte-toi avec ton compte pour jouer dans cette salle.</p>
        <AuthCard onAuth={(p) => setUser(p.name)} />
      </main>
    );
  }

  if (!state) {
    return (
      <main>
        <p className={roomError ? "notice" : "tagline"} role={roomError ? "alert" : undefined}>
          {roomError || "Chargement…"}
        </p>
        {roomError && <a className="button ghost" href="/">Retour à l'accueil</a>}
      </main>
    );
  }

  if (kicked) {
    return (
      <main>
        <div className="card">
          <h1>🚫 Tu as été expulsé de la partie</h1>
          <p className="tagline">L’hôte t’a retiré de cette partie. Tu ne peux plus y répondre ni y retourner.</p>
          <a className="button ghost" href="/">Retour à l’accueil</a>
        </div>
      </main>
    );
  }

  const q = state.question;
  // The local choice locks the screen at once, without waiting for the server to echo it.
  const myAnswered = Boolean(q && (choice !== null || q.answered.includes(user)));
  const result = state.results?.[user];
  const spectating = !me;
  const themeName = (id) => themes.find((t) => t.id === id)?.name ?? id;
  const themeIcon = (id) => themes.find((t) => t.id === id)?.icon ?? "";
  const answerLabel = q?.answerText ?? (q?.answer !== undefined ? q.options?.[q.answer] : "");

  const pickTheme = (theme) => run(`theme-${theme}`, async () => {
    await api("/api/party/pick-theme", { code, theme });
    setPicked(theme);
  });

  const textAnswer = [artist, title].map((part) => part.trim()).filter(Boolean).join(ANSWER_SEPARATOR);
  const submitAnswer = (answer) => run(`answer-${answer}`, async () => {
    setChoice(answer);
    try {
      await api("/api/answer", { code, answer });
    } catch (error) {
      setChoice(null);
      throw error;
    }
  });

  const pickTeam = (team) => run(`team-${team}`, () => api("/api/party/pick-team", { code, team }));

  // Moves of the « Maillon faible »; resolves to true once the server took them.
  const send = async (action, payload = {}) => {
    setNotice("");
    try {
      await api(action === "answer" ? "/api/answer" : `/api/party/${action}`, { code, ...payload });
      return true;
    } catch {
      setNotice("Trop tard, c’est déjà passé !");
      return false;
    }
  };

  const startDuel = () => {
    if (state.players.some((p) => !p.theme) && !window.confirm("Des thèmes n'ont pas été choisis. Les attribuer aléatoirement et lancer ?")) return;
    run("start-duel", () => api("/api/duel/start", { code }));
  };

  const leaveLobby = () => run("leave", async () => {
    await api(state.mode === "duel" ? "/api/duel/cancel" : "/api/party/leave", { code });
    window.location.href = "/";
  });

  const quitGame = () => {
    if (spectating) {
      window.location.href = "/";
      return;
    }
    const duel = state.mode === "duel";
    const warning = duel
      ? "Quitter le duel ? Il sera compté comme une défaite."
      : state.host === user
        ? "Quitter la partie ? Elle sera fermée pour tous les joueurs."
        : "Quitter la partie ? Tu ne pourras plus y répondre.";
    if (!window.confirm(warning)) return;
    run("quit", async () => {
      await api(duel ? "/api/duel/forfeit" : "/api/party/leave", { code });
      window.location.href = "/";
    });
  };

  const kickPlayer = (name) => {
    if (!window.confirm(`Expulser ${name} de la partie ?`)) return;
    run(`kick-${name}`, () => api("/api/party/kick", { code, username: name }));
  };

  const rematch = () => {
    const opponent = state.players.find((p) => p.name !== user);
    if (!opponent) return;
    run("rematch", async () => {
      await api("/api/duel/challenge", {
        to: opponent.name,
        numQuestions: state.numQuestions,
        levels: state.levels,
      });
      setNotice(`⚔️ Revanche proposée à ${opponent.name}`);
    });
  };

  const control = (action) => run(action, () => api(`/api/party/${action}`, { code }));

  const startParty = () => {
    if (state.players.some((p) => !p.theme) && !window.confirm("Des thèmes n'ont pas été choisis. Les attribuer aléatoirement et lancer ?")) return;
    control("start");
  };

  const endGame = () => {
    if (window.confirm("Terminer la partie maintenant ? Le classement final s'affichera.")) control("end");
  };

  const cancelParty = () => {
    if (!window.confirm("Annuler la partie pour tous les joueurs ?")) return;
    run("cancel", async () => {
      await api("/api/party/leave", { code });
      window.location.href = "/";
    });
  };

  const weakest = state.mode === "weakest";
  const myTeam = state.teams?.find((team) => team.players.includes(user));
  const penalty = state.killer ? 50 : 25;
  const isHost = state.mode !== "duel" && state.host === user;
  const hostControls = isHost ? (
    <>
      <button className="ghost host-toggle" onClick={() => setAnimating((open) => !open)} aria-expanded={animating}>
        🎙️ {animating ? "Fermer le mode animateur" : "Mode animateur"}
      </button>
      {animating && (
        <section className="card host-panel">
          <h3>Mode animateur</h3>
          {state.phase === "lobby" ? (
            <>
              <button onClick={startParty} disabled={Boolean(busy)}>Lancer la partie ▶</button>
              <button className="ghost" onClick={cancelParty} disabled={Boolean(busy)}>Annuler la partie</button>
            </>
          ) : (
            <>
              <button className="ghost" onClick={() => control(state.phase === "paused" ? "resume" : "pause")} disabled={Boolean(busy)}>
                {state.phase === "paused" ? "▶ Reprendre" : "⏸ Pause"}
              </button>
              <button onClick={() => control("next")} disabled={Boolean(busy) || state.phase === "paused"}>
                {state.phase === "question" ? (weakest ? "Passer la question ▶" : "Révéler la réponse") : weakest ? "Continuer ▶" : "Question suivante ▶"}
              </button>
              <button className="pink" onClick={endGame} disabled={Boolean(busy)}>Terminer la partie</button>
            </>
          )}
          {state.players.length > 1 && (
            <details className="host-players">
              <summary>Gérer les joueurs</summary>
              {state.players.filter((p) => p.name !== user).map((p) => (
                <div className="host-player-row" key={p.name}>
                  <span>{p.name}</span>
                  <button className="ghost kick-button" onClick={() => kickPlayer(p.name)} disabled={Boolean(busy)}>Expulser</button>
                </div>
              ))}
            </details>
          )}
        </section>
      )}
    </>
  ) : null;

  const inQuestion = (state.phase === "question" || state.phase === "reveal" || state.phase === "paused") && Boolean(q);
  const inGame = inQuestion || Boolean(state.weakest);
  // Stays true when the host pauses during a reveal.
  const revealed = q?.answer !== undefined;
  const locked = spectating || state.phase !== "question" || myAnswered || Boolean(busy);

  return (
    <main className={`phone stack ${inGame ? "fit" : ""}`}>
      <Header>
        {inQuestion && <span className="pill">{state.qIndex + 1} / {state.numQuestions}</span>}
      </Header>
      <div className="who-row">
        <p className="who">{myTeam ? `${myTeam.icon} ` : ""}<b>{user}</b>{myTeam ? ` · ${myTeam.name}` : ""}</p>
        {inGame && <button className="ghost small-button" onClick={quitGame} disabled={Boolean(busy)}>Quitter la partie</button>}
      </div>
      {!connected && <p className="notice" role="status">Reconnexion au direct… les actions peuvent être refusées hors ligne.</p>}
      {roomError && state && <p className="notice" role="status">{roomError}</p>}
      <div className="notice" role="status" aria-live="polite">{notice}</div>

      {state.phase === "lobby" && (
        <div className="stack">
          <h2 className="title-l center">
            {state.mode === "duel"
              ? `⚔️ Duel${state.players.find((p) => p.name !== user) ? ` contre ${state.players.find((p) => p.name !== user).name}` : ""}`
              : spectating ? "Entrée dans le lobby…" : weakest ? "Choisis un thème pour les autres" : "Choisis ton thème"}
          </h2>
          <p className="center">{weakest ? "🔗 Le maillon faible" : `${state.numQuestions} questions`} · Niveau : {levelsLabel(state.levels)}</p>
          {state.killer && <p className="center">💀 Mode Killer : -50 points si tu te trompes. Sans réponse : 0 point.</p>}
          {state.teams && !spectating && (
            <>
              <p className="center">Choisis ton équipe. Une erreur coûte {penalty} points, « Je ne sais pas » n’en coûte aucun.</p>
              <div className="team-picker">
                {[...state.teams].sort((a, b) => a.id.localeCompare(b.id)).map((team) => (
                  <button
                    key={team.id}
                    className={`theme-btn team-${team.id} ${team === myTeam ? "picked" : ""}`}
                    aria-pressed={team === myTeam}
                    disabled={Boolean(busy)}
                    onClick={() => pickTeam(team.id)}
                  >
                    <span className="icon" aria-hidden="true">{team.icon}</span>
                    <span>{team === myTeam ? "✓ " : ""}{team.name}</span>
                    <span className="small">{team.players.join(", ") || "Personne"}</span>
                  </button>
                ))}
              </div>
            </>
          )}
          {weakest && (
            <p className="center">
              Chacun son tour, vous faites monter une somme commune. Juste avant ta question, tu peux dire « banque » pour la mettre à l’abri. À chaque fin de manche, vous votez pour éliminer quelqu’un, ou personne. Éliminé ? Une minute sans faute sur ton téléphone et tu reviens.
            </p>
          )}
          {spectating && <p className="center">Si la partie ne s’ouvre pas automatiquement, réessaie depuis l’accueil.</p>}
          {!spectating && (
            <div className="theme-grid">
              {[...themes, { id: "random", icon: "🎲", name: "Aléatoire" }].map((t) => (
                <button
                  key={t.id}
                  className={`theme-btn ${picked === t.id ? "picked" : ""}`}
                  onClick={() => pickTheme(t.id)}
                  disabled={Boolean(busy)}
                  aria-pressed={picked === t.id}
                >
                  <span className="icon" aria-hidden="true">{t.icon}</span>
                  <span>{picked === t.id ? "✓ " : ""}{t.name}</span>
                </button>
              ))}
            </div>
          )}
          {!spectating && <p className="center small">{weakest ? "Tu n’auras jamais de question sur le thème que tu choisis : elles seront pour les autres. " : ""}Aléatoire pioche les questions dans tous les thèmes.</p>}
          {state.mode === "duel" && !spectating ? (
            <>
              <p className="center">Les questions alternent entre les joueurs.</p>
              <button onClick={startDuel} disabled={Boolean(busy)}>⚔️ Lancer le duel</button>
              <button className="ghost" onClick={leaveLobby} disabled={Boolean(busy)}>Annuler le duel</button>
            </>
          ) : state.mode !== "duel" && !spectating ? (
            <>
              <p className="center">En attente de l'hôte…</p>
              <button className="ghost" onClick={leaveLobby} disabled={Boolean(busy)}>Quitter la partie</button>
            </>
          ) : null}
          {hostControls}
        </div>
      )}

      {state.weakest && (
        <>
          <WeakestPad
            state={state}
            user={user}
            busy={Boolean(busy)}
            send={send}
            sendAnswer={(answer, question) => send("answer", { answer, question })}
            themeLabel={(id) => `${themeIcon(id)} ${themeName(id)}`}
          />
          {hostControls}
        </>
      )}

      {inQuestion && (
        <div className="question-wrap stack">
          {!revealed && (
            <TimerBar
              deadline={q.deadline}
              total={q.total}
              paused={state.paused}
              remaining={q.remaining}
              vibrate={!spectating && !myAnswered}
              questionId={state.qIndex}
            />
          )}
          {state.paused && <p className="notice">⏸ Pause par l'hôte…</p>}
          {spectating && <p className="notice">👀 Mode spectateur — les réponses sont désactivées.</p>}

          {revealed && state.results && me ? (
            <>
              <section className="card center">
                <h2 className="title-l">
                  {result?.passed ? "Tu ne savais pas 🤷" : !result?.answered ? "Pas de réponse" : result.correct ? "Bravo ! 🎉" : "Presque ! 😅"}
                </h2>
                {result?.correct ? (
                  <>
                    <p className="title-l">+{result.gained}</p>
                    {result.both && <p><b>🎤 + 🎵 Artiste et titre : {BOTH_BONUS} points de bonus !</b></p>}
                  </>
                ) : (
                  <>
                    {result?.gained < 0 && <p className="title-l">{result.gained}</p>}
                    <p>
                      {q.freeText && result?.answer ? `Ta réponse : ${result.answer} · ` : ""}
                      La bonne réponse était <b>{answerLabel}</b>
                    </p>
                  </>
                )}
                {SOURCE_TYPES.includes(q.type) && q.source && (
                  <p className="small">{SOURCE_ICONS[q.type] ?? "📷"} {q.source}</p>
                )}
              </section>
              <section className="card score-card">
                <b>Ton score</b>
                <span className="title-l">{me.score}</span>
              </section>
              {state.teams && <TeamBoard teams={state.teams.filter((t) => t.players.length)} results={state.results} me={user} />}
              <Standings players={state.ranking ?? state.players} results={state.results} me={user} />
            </>
          ) : (
            <>
              <p className="owner-tag">
                {q.owner ? `Question de ${q.owner} · ` : ""}{themeName(q.theme)}
              </p>
              {state.mode !== "duel" ? (
                <>
                  <div className="prompt">{q.prompt}</div>
                  {TV_HINTS[q.type] && <p className="small">{TV_HINTS[q.type]}</p>}
                </>
              ) : (
                <>
                  <QuestionVisual
                    type={q.type}
                    visual={q.visual}
                    autoplay={state.mode === "duel"}
                    stop={revealed || state.paused}
                    paused={state.paused}
                  />
                  <div className="prompt">{q.prompt}</div>
                </>
              )}
              {q.revealing && !myAnswered && !spectating && (
                <p className="notice">⚡ Réponds vite : jusqu’à {BASE + REVEAL_SPEED} points !</p>
              )}
              {q.freeText ? (
                <form
                  className="card free-answer"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (textAnswer) submitAnswer(textAnswer);
                  }}
                >
                  <label htmlFor="free-answer-artist">🎤 Artiste</label>
                  <input
                    id="free-answer-artist"
                    value={artist}
                    onChange={(event) => setArtist(event.target.value)}
                    placeholder="Ex. Daft Punk"
                    maxLength={75}
                    autoComplete="off"
                    disabled={locked}
                  />
                  <label htmlFor="free-answer-title">🎵 Titre{q.theme === "movies" ? " ou film" : ""}</label>
                  <input
                    id="free-answer-title"
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    placeholder="Ex. One More Time"
                    maxLength={75}
                    autoComplete="off"
                    disabled={locked}
                  />
                  <p><b>Un seul suffit. Les deux : +{BOTH_BONUS} points !</b></p>
                  <button type="submit" disabled={locked || !textAnswer}>Valider</button>
                  <p className="small">Les petites fautes de frappe sont tolérées.</p>
                </form>
              ) : (
                <div className="opts">
                  {q.options.map((opt, i) => {
                    const mine = myAnswered && choice === i;
                    let cls = `opt opt-${i % 4}`;
                    if (myAnswered) cls += mine ? " selected" : " dim";
                    return (
                      <button key={i} className={cls} disabled={locked} aria-pressed={mine} onClick={() => submitAnswer(i)}>
                        <span><span className="opt-letter" aria-hidden="true">{LETTERS[i]}</span>{opt}</span>
                        {mine && <span className="small">✓ Ton choix</span>}
                      </button>
                    );
                  })}
                </div>
              )}
              {(state.killer || state.teams) && !spectating && (!myAnswered || choice === PASS_ANSWER) && (
                <button className="ghost" disabled={locked} aria-pressed={choice === PASS_ANSWER} onClick={() => submitAnswer(PASS_ANSWER)}>
                  🤷 Je ne sais pas
                </button>
              )}
              {state.killer && !spectating && !myAnswered && (
                <p className="notice">💀 Une erreur : -50 points. Sans réponse : 0.</p>
              )}
              {state.teams && !state.killer && !spectating && !myAnswered && (
                <p className="small">Une erreur coûte {penalty} points à ton équipe. « Je ne sais pas » : 0 point.</p>
              )}
              {myAnswered ? (
                <section className="card center">
                  <b>Réponse verrouillée ✅</b>
                  <p>En attente des autres joueurs…</p>
                </section>
              ) : (
                !spectating && !q.freeText && <p className="center small touch-hint">Touche une réponse pour la verrouiller.</p>
              )}
            </>
          )}
          {hostControls}
        </div>
      )}

      {state.phase === "ended" && state.final && (
        <div className="stack center">
          <h2 className="title-l">{state.mode === "duel" ? "⚔️ Résultat du duel" : "🏁 Classement"}</h2>
          {state.final.forfeit && <p>{state.final.forfeit} a quitté le duel.</p>}
          {state.final.draw ? (
            <p className="notice">🤝 Égalité : {state.final.winners.join(" et ")}</p>
          ) : state.final.winner ? (
            <p className="notice">🏆 {state.final.winner} {state.final.teams ? "gagnent" : "gagne"}{weakest ? ` ${state.final.pot} €` : ""} !</p>
          ) : null}
          <Podium me={user} entries={podiumEntries(state)} />
          {state.mode === "duel" && state.players.length === 2 && (
            <section className="card">
              <div className="duel-score">
                <span className="duel-score-name">{state.players[0].name}</span>
                <span className="duel-score-num">{state.players[0].score} – {state.players[1].score}</span>
                <span className="duel-score-name">{state.players[1].name}</span>
              </div>
              {state.final.rounds?.length > 0 && (
                <div className="rounds">
                  {state.final.rounds.map((r, i) => {
                    const [pa, pb] = state.players;
                    const ga = r.results?.[pa?.name]?.gained ?? 0;
                    const gb = r.results?.[pb?.name]?.gained ?? 0;
                    const draw = ga === gb;
                    return (
                      <div key={i} className="round">
                        <div
                          className={`round-bar left ${ga > gb ? "win" : draw && ga > 0 ? "draw" : "lose"}`}
                          data-label={ga > 0 ? `+${ga}` : "–"}
                        />
                        <div className="round-theme">
                          <span className="round-num">Tour {i + 1}</span>
                          {themeIcon(r.theme)} {themeName(r.theme)}
                        </div>
                        <div
                          className={`round-bar right ${gb > ga ? "win" : draw && gb > 0 ? "draw" : "lose"}`}
                          data-label={gb > 0 ? `+${gb}` : "–"}
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}
          {state.final.eloPending && <p>Mise à jour du classement Elo…</p>}
          {state.final.eloError && <p className="notice">❌ Le score est terminé, mais le classement Elo n'a pas pu être enregistré.</p>}
          {state.final.elo && (
            <div className="chips center-chips">
              {Object.entries(state.final.elo).map(([name, e]) => (
                <span key={name} className="pill">{name}: {e.elo} ({e.delta >= 0 ? `+${e.delta}` : e.delta})</span>
              ))}
            </div>
          )}
          {state.final.teams && <TeamBoard teams={state.final.teams} me={user} />}
          {!weakest && <Standings players={state.final.ranking} me={user} />}
          <Highlights final={state.final} me={user} />
          {state.mode === "duel" && !spectating && <button onClick={rematch} disabled={Boolean(busy)}>⚔️ Proposer une revanche</button>}
          <a className="button ghost" href="/">Retour à l'accueil</a>
        </div>
      )}
    </main>
  );
}
