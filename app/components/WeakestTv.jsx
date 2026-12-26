"use client";

import QuestionVisual from "./question/index.jsx";
import Waveform from "./question/Waveform.jsx";
import TimerBar from "./TimerBar.jsx";
import useNow, { clock } from "./useNow.js";

const LETTERS = ["A", "B", "C", "D"];
const SOURCE_ICONS = { sound: "🎵", video: "🎬" };
const FINAL_QUESTIONS = 5;

function Chain({ steps, chain, lost }) {
  return (
    <ol className="chain" aria-label="Chaîne de gains">
      {steps.map((value, i) => (
        <li key={value} className={i + 1 === chain ? "now" : i < chain ? "done" : ""}>{value} €</li>
      )).reverse()}
      {lost > 0 && <li className="lost">−{lost} €</li>}
    </ol>
  );
}

function FinalBoard({ final }) {
  const length = Math.max(FINAL_QUESTIONS, ...final.players.map((name) => final.answers[name].length));
  return (
    <div className="final-board">
      {final.players.map((name) => (
        <div key={name} className="card final-row">
          <b className="player-name">{name}</b>
          <span className="final-marks">
            {Array.from({ length }, (_, i) => {
              const mark = final.answers[name][i];
              return <span key={i} className={`mark ${mark === undefined ? "" : mark ? "good" : "bad"}`}>{mark === undefined ? "·" : mark ? "✓" : "✗"}</span>;
            })}
          </span>
        </div>
      ))}
    </div>
  );
}

function Comebacks({ wl, now }) {
  if (!wl.out.length) return null;
  return (
    <section className="card comebacks">
      <h3>🚪 Dans le couloir des éliminés</h3>
      {wl.out.map((name) => {
        const c = wl.comebacks[name];
        const trying = Boolean(c?.question);
        const done = trying ? Math.min(100, ((now - c.startedAt) / c.total) * 100) : 0;
        return (
          <div key={name} className="comeback-row">
            <b>{name}</b>
            {trying ? (
              <>
                <div className="timer"><div style={{ width: `${done}%` }} /></div>
                <span>{c.goal > now ? `retour dans ${clock(c.goal - now)}` : "dernière question !"} · {c.done} ✓</span>
              </>
            ) : (
              <span className="small">{c?.failed ? `a raté son retour après ${c.failed.seconds} s` : "mijote son retour…"}</span>
            )}
          </div>
        );
      })}
    </section>
  );
}

// The players in playing order, the current one first; the eliminated ones last.
function Turns({ wl, playing }) {
  return (
    <ol className="turns" aria-label="Ordre de passage">
      {wl.turns.map((name, i) => (
        <li key={name} className={i === 0 ? "now" : i === 1 ? "next" : ""}>
          <span className="small">{i === 0 ? (playing ? "🎤 Joue" : "➡️ À suivre") : i === 1 ? (playing ? "➡️ Ensuite" : "Puis") : ""}</span>
          <b>{name}</b>
        </li>
      ))}
      {!wl.final && wl.out.map((name) => <li key={name} className="gone"><b>{name}</b></li>)}
    </ol>
  );
}

function Verdict({ verdict }) {
  const names = Object.keys(verdict.stats).sort((a, b) => (verdict.tally[b] ?? 0) - (verdict.tally[a] ?? 0));
  return (
    <div className="stack center">
      <h2 className="title-l verdict-text">{verdict.text}</h2>
      {verdict.tie && <p className="lead">Égalité des votes : le maillon fort, {verdict.strongest}, a fait pencher la balance.</p>}
      <table className="stats-table card">
        <thead><tr><th scope="col">Joueur</th><th scope="col">Bonnes réponses</th><th scope="col">Mis en banque</th><th scope="col">Votes contre</th><th scope="col">A voté contre</th></tr></thead>
        <tbody>
          {names.map((name) => (
            <tr key={name} className={name === verdict.out ? "me" : ""}>
              <th scope="row">
                {name === verdict.out ? "👋 " : ""}{name}
                {name === verdict.strongest ? " 💪 maillon fort" : name === verdict.weakest ? " 🪫 maillon faible" : ""}
              </th>
              <td>{verdict.stats[name].correct}/{verdict.stats[name].asked}</td>
              <td>{verdict.stats[name].banked} €</td>
              <td>{verdict.tally[name] ?? 0}</td>
              <td>{verdict.votes[name] === undefined ? "–" : verdict.votes[name] || "personne"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function WeakestTv({ state, audioRef, themeLabel }) {
  const wl = state.weakest;
  const now = useNow(state.paused ? wl.now : null);
  const { question: q, result, phase, final } = wl;
  const left = Math.max(0, wl.deadline - now);
  const revealed = phase === "reveal";
  const canBank = revealed && !final && wl.chain > 0 && wl.next;
  const amount = wl.chain > 0 ? wl.steps[wl.chain - 1] : 0;
  const roundLeft = wl.roundDeadline ? Math.min(wl.roundMs, wl.roundDeadline - now) : null;

  return (
    <div className="stack fill">
      <div className="weakest-bar">
        <div className="card"><span className="small">Cagnotte</span><b className="title-l">{wl.pot} €</b></div>
        {!final && <div className="card"><span className="small">Manche {wl.round}</span><b className="title-l">{phase === "vote" || phase === "verdict" ? "Vote" : roundLeft > 0 ? clock(roundLeft) : "Gong !"}</b></div>}
        {!final && <div className="card"><span className="small">En banque cette manche</span><b className="title-l">{wl.roundPot} €</b></div>}
      </div>
      {wl.news && <p key={wl.news.id} className="lead news">{wl.news.icon} {wl.news.text}</p>}

      {phase === "intro" && (
        <div className="stack center">
          {final ? (
            <>
              <h2 className="title-xl">⚔️ La finale</h2>
              <p className="title-l">{final.players.join(" contre ")}</p>
              <p className="lead">{FINAL_QUESTIONS} questions chacun, puis mort subite en cas d’égalité. {wl.pot} € pour un seul gagnant.</p>
            </>
          ) : (
            <>
              <h2 className="title-xl">Manche {wl.round}</h2>
              <p className="lead">Répondez chacun votre tour pour faire monter la chaîne. Une erreur, et tout ce qui n’est pas en banque est perdu.</p>
              <p className="title-l">{wl.next} commence</p>
            </>
          )}
          <TimerBar deadline={wl.deadline} total={wl.total} paused={state.paused} remaining={left} />
        </div>
      )}

      {final && <FinalBoard final={final} />}

      {q && (
        <div className={`weakest-stage ${final ? "finale" : ""}`}>
          {!final && <Chain steps={wl.steps} chain={wl.chain} lost={revealed ? result?.lost : 0} />}
          <div className="question-wrap stack">
            <p className="turn">🎤 <b>{q.player}</b> <span className="pill">{themeLabel(q.theme)}</span></p>
            <QuestionVisual key={q.id} type={q.type} visual={q.visual} autoplay externalAudioRef={audioRef} stop={revealed || state.paused} paused={state.paused} />
            <div className="prompt">{q.prompt}</div>
            {!revealed && q.type === "sound" && <section className="card"><Waveform playing={!state.paused} /></section>}
            {!revealed && <TimerBar deadline={wl.deadline} total={wl.total} paused={state.paused} remaining={left} />}
            <div className="opts">
              {q.options.map((opt, i) => (
                <div key={i} className={`opt opt-${i % 4} ${revealed ? (i === q.answer ? "correct" : "dim") : ""}`}>
                  <span><span className="opt-letter" aria-hidden="true">{LETTERS[i]}</span>{opt}</span>
                  {revealed && result?.answered && result.answer === i && <span className="pill answer-pill">{q.player}</span>}
                </div>
              ))}
            </div>
            {revealed && result && (
              <p className="title-l">
                {result.skipped ? "⏭ Question passée"
                  : result.jackpot ? "🎉 Chaîne complète, tout part en banque !"
                    : result.correct ? `✅ Bien joué, ${q.player} !`
                      : `${result.answered ? "❌ Raté" : "⌛ Trop tard"}${result.lost ? `, ${result.lost} € envolés` : ""}`}
              </p>
            )}
            {canBank && <p className="lead">{wl.next}, <b>banque</b> sur ton téléphone pour garder {amount} €, ou tente de continuer !</p>}
            {revealed && wl.lastBank && !final && wl.chain === 0 && result?.correct && <p className="lead">🏦 {wl.lastBank.player} met {wl.lastBank.amount} € en banque</p>}
            {revealed && q.source && <p className="notice">{SOURCE_ICONS[q.type] ?? "📷"} {q.source}</p>}
          </div>
          <Turns wl={wl} playing={!revealed} />
        </div>
      )}

      {phase === "vote" && (
        <div className="stack center">
          <h2 className="title-xl">🗳️ Qui est le maillon faible ?</h2>
          <p className="lead">
            {wl.roundPot} € mis en banque cette manche.
            {wl.vote.lostAtGong > 0 ? ` ${wl.vote.lostAtGong} € perdus au gong, faute de banque.` : ""} Votez en secret sur votre téléphone, ou choisissez de n’éliminer personne.
          </p>
          <ul className="player-cards">
            {wl.vote.candidates.map((name) => (
              <li key={name} className="card">
                <span className="player-icon" aria-hidden="true">{wl.vote.voted.includes(name) ? "✅" : "🤔"}</span>
                <span className="player-name">{name}</span>
              </li>
            ))}
          </ul>
          <TimerBar deadline={wl.deadline} total={wl.total} paused={state.paused} remaining={left} />
        </div>
      )}

      {phase === "verdict" && <Verdict verdict={wl.verdict} />}

      {!final && <Comebacks wl={wl} now={now} />}
      {state.paused && <div className="paused-banner center">⏸ Pause</div>}
    </div>
  );
}
