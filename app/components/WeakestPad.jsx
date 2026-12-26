"use client";

import { useEffect, useState } from "react";
import QuestionVisual from "./question/index.jsx";
import TimerBar from "./TimerBar.jsx";
import { YOUR_TURN, buzz } from "./buzz.js";
import useNow, { clock } from "./useNow.js";

const LETTERS = ["A", "B", "C", "D"];
const NOBODY = "";

function Options({ question, disabled, onAnswer }) {
  const [choice, setChoice] = useState(null);
  const choose = async (i) => {
    setChoice(i);
    if (!(await onAnswer(i, question.id))) setChoice(null);
  };
  return (
    <div className="opts">
      {question.options.map((opt, i) => (
        <button
          key={i}
          className={`opt opt-${i % 4} ${choice === null ? "" : choice === i ? "selected" : "dim"}`}
          disabled={disabled || choice !== null}
          onClick={() => choose(i)}
        >
          <span><span className="opt-letter" aria-hidden="true">{LETTERS[i]}</span>{opt}</span>
        </button>
      ))}
    </div>
  );
}

function Comeback({ wl, mine, now, paused, busy, send, answer }) {
  if (wl.final) {
    return <section className="card center"><h2>La finale a commencé</h2><p>Trop tard pour revenir. Installe-toi et profite du spectacle.</p></section>;
  }
  if (mine.question) {
    const q = mine.question;
    const left = mine.goal - now;
    return (
      <>
        <section className="card">
          <b className="center">🧟 {left > 0 ? `Retour dans ${clock(left)}` : "Dernière question : réponds juste et tu reviens !"}</b>
          <div className="timer"><div style={{ width: `${Math.min(100, ((now - mine.startedAt) / mine.total) * 100)}%` }} /></div>
          <span className="small center">{mine.done} bonne{mine.done > 1 ? "s" : ""} réponse{mine.done > 1 ? "s" : ""} · une seule erreur et tout s’arrête</span>
        </section>
        <TimerBar deadline={q.deadline} total={q.total} paused={paused} remaining={q.deadline - now} vibrate questionId={q.id} />
        <QuestionVisual key={q.id} type={q.type} visual={q.visual} autoplay />
        <div className="prompt">{q.prompt}</div>
        <Options key={`o${q.id}`} question={q} disabled={paused} onAnswer={answer} />
      </>
    );
  }
  const wait = (mine.lockedUntil ?? 0) - now;
  return (
    <section className="card center">
      <h2>🚪 Tu es dans le couloir</h2>
      {mine.failed && (
        <p>
          Raté après {mine.failed.seconds} s. « {mine.failed.prompt} »<br />
          {mine.failed.yours ? `Tu as répondu ${mine.failed.yours}. ` : "Tu n’as pas répondu à temps. "}
          C’était <b>{mine.failed.answerText}</b>.
        </p>
      )}
      <p>Réponds aux questions sans aucune faute pendant {Math.round(mine.total / 1000)} secondes, et tu reviens dans la partie.</p>
      <button onClick={() => send("comeback")} disabled={busy || paused || wait > 0}>
        {wait > 0 ? `Respire… ${Math.ceil(wait / 1000)} s` : mine.failed ? "🔁 Retenter ma chance" : "🧟 Tenter mon retour"}
      </button>
    </section>
  );
}

export default function WeakestPad({ state, user, busy, send, sendAnswer, themeLabel }) {
  const wl = state.weakest;
  const now = useNow(state.paused ? wl.now : null);
  const [vote, setVote] = useState(null);
  const { phase, question: q, final, result, verdict } = wl;
  const playing = state.players.some((p) => p.name === user);
  const active = wl.active.includes(user);
  const myTurn = phase === "question" && q?.player === user;
  const amount = wl.chain > 0 ? wl.steps[wl.chain - 1] : 0;
  const left = Math.max(0, wl.deadline - now);
  // Somebody on their way back needs the whole screen for the question.
  const returning = Boolean(wl.comebacks[user]?.question);

  useEffect(() => setVote(null), [wl.round]);
  useEffect(() => {
    if (myTurn || (phase === "vote" && active)) buzz(YOUR_TURN);
  }, [myTurn, phase, active]);

  const castVote = async (target) => {
    if (await send("vote", { target })) setVote(target);
  };

  return (
    <div className="question-wrap stack">
      {!returning && <div className="weakest-bar">
        <div className="card"><span className="small">Cagnotte</span><b>{wl.pot} €</b></div>
        {!final && <div className="card"><span className="small">Chaîne</span><b>{amount} €</b></div>}
        {!final && wl.roundDeadline && phase !== "vote" && phase !== "verdict" && (
          <div className="card"><span className="small">Manche {wl.round}</span><b>{clock(Math.min(wl.roundMs, wl.roundDeadline - now))}</b></div>
        )}
      </div>}
      {state.paused && <p className="notice">⏸ Pause par l’hôte…</p>}
      {wl.news && <p key={wl.news.id} className="notice news">{wl.news.icon} {wl.news.text}</p>}
      {!playing && <p className="notice">👀 Mode spectateur</p>}

      {playing && !active ? (
        <>
          {phase === "verdict" && verdict.out === user && !returning && <section className="card center"><h2 className="title-l">👋</h2><p>{verdict.text}</p></section>}
          <Comeback wl={wl} mine={wl.comebacks[user] ?? { total: 60_000 }} now={now} paused={state.paused} busy={busy} send={send} answer={sendAnswer} />
        </>
      ) : myTurn ? (
        <>
          <h2 className="title-l">🎤 À toi !</h2>
          <TimerBar deadline={wl.deadline} total={wl.total} paused={state.paused} remaining={left} vibrate questionId={q.id} />
          <p className="owner-tag">{themeLabel(q.theme)}{["image", "sound", "video"].includes(q.type) ? " · 📺 regarde et écoute la TV" : ""}</p>
          <div className="prompt">{q.prompt}</div>
          <Options key={q.id} question={q} disabled={state.paused} onAnswer={sendAnswer} />
        </>
      ) : phase === "vote" && active && wl.vote.candidates.includes(user) ? (
        <>
          <h2 className="title-l">🗳️ Qui est le maillon faible ?</h2>
          <TimerBar deadline={wl.deadline} total={wl.total} paused={state.paused} remaining={left} vibrate={vote === null} questionId={`v${wl.round}`} />
          <p>Ton vote reste secret jusqu’au verdict. Tu peux le changer tant que tout le monde n’a pas voté.</p>
          <div className="vote-list">
            {wl.vote.candidates.filter((name) => name !== user).map((name) => (
              <button key={name} className={vote === name ? "pink" : "ghost"} aria-pressed={vote === name} disabled={busy || state.paused} onClick={() => castVote(name)}>
                {vote === name ? "✓ " : ""}{name}
              </button>
            ))}
            <button className={vote === NOBODY ? "" : "ghost"} aria-pressed={vote === NOBODY} disabled={busy || state.paused} onClick={() => castVote(NOBODY)}>
              {vote === NOBODY ? "✓ " : ""}🕊️ N’éliminer personne
            </button>
          </div>
        </>
      ) : (
        <>
          {phase === "reveal" && result && (
            <section className="card center">
              <h2 className="title-l">
                {result.skipped ? "⏭ Question passée" : result.player === user
                  ? result.correct ? "Bravo ! 🎉" : "Raté ! 😅"
                  : `${result.player} ${result.correct ? "a bon ✅" : "s’est trompé ❌"}`}
              </h2>
              {!result.correct && <p>La bonne réponse était <b>{q.answerText}</b>{result.lost ? `. ${result.lost} € envolés !` : ""}</p>}
              {result.jackpot && <p>🎉 Chaîne complète : tout part en banque !</p>}
            </section>
          )}
          {phase === "reveal" && wl.next === user && !final && wl.chain > 0 ? (
            <>
              <button className="bank-button" onClick={() => send("bank")} disabled={busy || state.paused}>🏦 Banque ! Garder {amount} €</button>
              <p>C’est à toi ensuite. Mets l’argent à l’abri maintenant, ou laisse la chaîne monter : si tu te trompes, tout est perdu.</p>
              <TimerBar deadline={wl.deadline} total={wl.total} paused={state.paused} remaining={left} />
            </>
          ) : phase === "verdict" ? (
            <section className="card center"><p>{verdict.text}</p><p className="small">Les votes et les scores sont sur la TV.</p></section>
          ) : phase === "vote" ? (
            <section className="card center"><p>Le groupe vote…</p></section>
          ) : phase === "question" ? (
            <section className="card center"><p>🎤 <b>{q.player}</b> répond. {active && !final ? "Pas le droit de souffler !" : ""}</p>{wl.turns[1] && <p>Ensuite : <b>{wl.turns[1] === user ? "toi, tiens-toi prêt !" : wl.turns[1]}</b></p>}</section>
          ) : phase === "intro" ? (
            <section className="card center">
              <h2>{final ? "⚔️ La finale" : `Manche ${wl.round}`}</h2>
              <p>{final ? final.players.join(" contre ") : `${wl.next === user ? "Tu commences" : `${wl.next} commence`}, tiens-toi prêt !`}</p>
            </section>
          ) : (
            wl.next && <p>{wl.next === user ? "C’est à toi ensuite, tiens-toi prêt !" : <>Au tour de <b>{wl.next}</b></>}</p>
          )}
        </>
      )}
    </div>
  );
}
