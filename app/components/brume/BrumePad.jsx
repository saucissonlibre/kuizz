"use client";

import { useEffect, useState } from "react";
import { CARDS, KINDS, DETECTIVES, PLACES, SUSPECTS, TOOLS, cardOf, characterOf, destinations, isPlace, placeOf } from "../../../lib/game/brume/board.js";
import Header from "../Header.jsx";
import TimerBar from "../TimerBar.jsx";
import { YOUR_TURN, buzz } from "../buzz.js";
import Board from "./Board.jsx";
import Dice from "./Dice.jsx";
import { Card, Portrait } from "./Art.jsx";
import { Film, FilmReplay } from "./Film.jsx";
import useNow from "../useNow.js";
import { play as playSound, useSound } from "./sounds.js";
import { Solution } from "./Solution.jsx";

const MARKS = ["", "✗", "?", "★"];
const MARK_LABELS = ["à vérifier", "écarté", "douteux", "suspecté"];

const STEPS = [["roll", "Dés"], ["move", "Trajet"], ["ask", "Hypothèse"], ["wrap", "Fin"]];

const RULES = (
  <ol className="br-rules">
    <li><b>Ton but :</b> deviner les trois cartes du coffre, c’est-à-dire le voleur, l’objet et la cachette.</li>
    <li><b>Ton rôle :</b> tu es enquêteur. Les suspects sont les habitants de l’île, aucun joueur n’est coupable.</li>
    <li><b>Lance les dés</b> et va vers un lieu. Le bac relie le Port, le Café et la Grotte sans lancer les dés.</li>
    <li><b>Dans un lieu, fais une hypothèse :</b> un voleur, un objet, et ce lieu comme cachette. Pour en faire une autre, il faudra changer de lieu.</li>
    <li><b>Les autres répondent chacun leur tour.</b> Le premier qui a une de ces cartes te la montre en secret. Elle n’est donc pas dans le coffre : ton carnet la raye.</li>
    <li><b>Un double aux dés :</b> tu aperçois en plus une carte d’un autre joueur.</li>
    <li><b>Sûr de toi ? Accuse.</b> Un seul essai : juste, tu gagnes ; faux, tu n’enquêtes plus, mais tu montres encore tes cartes.</li>
  </ol>
);

// The player's own pencil marks stay on their phone.
function useMarks(code, user) {
  const key = `brume:${code}:${user}`;
  const [marks, setMarks] = useState({});
  useEffect(() => {
    try {
      setMarks(JSON.parse(localStorage.getItem(key)) ?? {});
    } catch {}
  }, [key]);
  const cycle = (id) => setMarks((current) => {
    const next = { ...current, [id]: ((current[id] ?? 0) + 1) % MARKS.length };
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {}
    return next;
  });
  return [marks, cycle];
}

function useSecret(code, rev, enabled) {
  const [secret, setSecret] = useState(null);
  useEffect(() => {
    if (!enabled) return undefined;
    let alive = true;
    let retry;
    const load = () => fetch(`/api/party/brume?code=${encodeURIComponent(code)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("unavailable"))))
      .then((d) => alive && setSecret(d.secret))
      .catch(() => {
        if (alive) retry = setTimeout(load, 1500);
      });
    load();
    return () => {
      alive = false;
      clearTimeout(retry);
    };
  }, [code, rev, enabled]);
  return secret;
}

function Picker({ cards, value, onChange, facts, marks }) {
  return (
    <div className="br-picker">
      {cards.map(({ id }) => (
        <Card key={id} id={id} small picked={value === id} onClick={() => onChange(id)} note={facts[id] ? facts[id].short : MARKS[marks[id] ?? 0]} />
      ))}
    </div>
  );
}

// Face down until its owner turns it over: somebody may be looking.
function HiddenCard({ id, label }) {
  const [open, setOpen] = useState(false);
  return open ? (
    <div className="br-reveal"><Card id={id} /><button className="ghost small-button" onClick={() => setOpen(false)}>Cacher</button></div>
  ) : (
    <button className="br-back" onClick={() => { setOpen(true); playSound("card"); }}><span aria-hidden="true">🌫️</span>{label}</button>
  );
}

function Notebook({ facts, marks, cycle }) {
  return (
    <div className="br-notebook">
      <p className="small">Tes cartes et celles qu’on t’a montrées sont rayées d’office. Touche une ligne pour la noter : ✗ écarté, ? douteux, ★ suspecté.</p>
      {KINDS.map(([kind, title]) => (
        <section key={kind}>
          <h3>{title}</h3>
          <ul>
            {CARDS.filter((card) => card.kind === kind).map((card) => {
              const fact = facts[card.id];
              const mark = marks[card.id] ?? 0;
              return (
                <li key={card.id}>
                  <button className={fact || mark === 1 ? "crossed" : mark === 3 ? "star" : ""} disabled={Boolean(fact)} onClick={() => cycle(card.id)} aria-label={`${card.name} : ${fact ? fact.long : MARK_LABELS[mark]}`}>
                    <span className="br-line">{card.name}</span>
                    <span className="br-mark">{fact ? fact.long : MARKS[mark]}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

function Accuse({ facts, marks, busy, onSend, onClose }) {
  const [trio, setTrio] = useState({ suspect: null, tool: null, place: null });
  const complete = trio.suspect && trio.tool && trio.place;
  const set = (kind) => (id) => setTrio((current) => ({ ...current, [kind]: id }));
  const accuse = () => {
    const names = [trio.suspect, trio.tool, trio.place].map((id) => cardOf(id).name).join(", ");
    if (window.confirm(`Accuser pour de bon ? ${names}. Si c’est faux, tu ne pourras plus gagner.`)) onSend("accuse", trio);
  };
  return (
    <section className="br-panel br-accuse">
      <h2>Accusation finale</h2>
      <p>Une seule par partie. Juste, tu gagnes. Fausse, tu ne joues plus, mais tu montres encore tes cartes.</p>
      <h3>Qui ?</h3><Picker cards={SUSPECTS} value={trio.suspect} onChange={set("suspect")} facts={facts} marks={marks} />
      <h3>Avec quoi ?</h3><Picker cards={TOOLS} value={trio.tool} onChange={set("tool")} facts={facts} marks={marks} />
      <h3>Caché où ?</h3><Picker cards={PLACES} value={trio.place} onChange={set("place")} facts={facts} marks={marks} />
      <button className="br-danger" disabled={!complete || busy} onClick={accuse}>J’accuse !</button>
      <button className="ghost" onClick={onClose}>Pas encore</button>
    </section>
  );
}

function Ask({ here, facts, marks, busy, onSend }) {
  const [suspect, setSuspect] = useState(null);
  const [tool, setTool] = useState(null);
  return (
    <section className="br-panel">
      <h2>Ton hypothèse</h2>
      <p>Cachette : <b>{placeOf(here).name}</b>, puisque tu y es. Choisis un voleur et un objet que tu n’as pas encore rayés : si quelqu’un a une de ces cartes, il te la montrera.</p>
      <h3>Volée par qui ?</h3><Picker cards={SUSPECTS} value={suspect} onChange={setSuspect} facts={facts} marks={marks} />
      <h3>Avec quoi ?</h3><Picker cards={TOOLS} value={tool} onChange={setTool} facts={facts} marks={marks} />
      <button disabled={!suspect || !tool || busy} onClick={() => onSend("ask", { suspect, tool })}>Poser la question à tous</button>
    </section>
  );
}

export default function BrumePad({ state, user, connected, notice, busy, act, control, leave, quit, end, kick }) {
  const { brume, final } = state;
  const mine = brume?.players.find((player) => player.name === user);
  const secret = useSecret(state.code, brume?.rev, Boolean(mine) && state.phase !== "lobby");
  const [marks, cycle] = useMarks(state.code, user);
  const [tab, setTab] = useState("play");
  const [accusing, setAccusing] = useState(false);
  const [hosting, setHosting] = useState(false);
  const [handOpen, setHandOpen] = useState(false);
  const phase = brume?.phase;
  const myTurn = Boolean(mine) && brume.turn === user;
  const mustShow = Boolean(mine) && phase === "show" && brume.ask?.holder === user;
  const isHost = state.host === user;

  const [replay, setReplay] = useState(false);
  const sound = useSound();
  const now = useNow(state.paused || state.phase !== "intro" ? 1 : null);

  useEffect(() => {
    if (state.phase !== "lobby" && ((myTurn && phase === "roll") || mustShow)) {
      buzz(YOUR_TURN);
      playSound(mustShow ? "knock" : "turn");
      setTab("play");
    }
  }, [myTurn, mustShow, phase === "roll", brume?.round]);
  useEffect(() => setAccusing(false), [brume?.round, phase]);

  if (final) {
    return (
      <main className="brume phone stack">
        <Header />
        <Solution final={final} me={user} />
        <a className="button ghost" href="/">Retour à l’accueil</a>
      </main>
    );
  }

  const hostPanel = isHost && (
    <>
      <button className="ghost host-toggle" onClick={() => setHosting((open) => !open)} aria-expanded={hosting}>{hosting ? "Fermer le mode animateur" : "Mode animateur"}</button>
      {hosting && (
        <section className="br-panel">
          {state.phase === "lobby" ? null : (
            <>
              <button className="ghost" onClick={() => control(state.paused ? "resume" : "pause")} disabled={busy}>{state.paused ? "▶ Reprendre" : "⏸ Pause"}</button>
              <button className="ghost" onClick={() => control("next")} disabled={busy || state.paused}>Passer cette étape ▶</button>
              <button className="ghost" onClick={end} disabled={busy}>Terminer la partie</button>
            </>
          )}
          {state.players.filter((p) => p.name !== user).map((p) => (
            <div className="host-player-row" key={p.name}><span>{p.name}</span><button className="ghost kick-button" onClick={() => kick(p.name)} disabled={busy}>Expulser</button></div>
          ))}
        </section>
      )}
    </>
  );
  const top = (
    <>
      {!connected && <p className="notice" role="status">Reconnexion au direct…</p>}
      <div className="notice" role="status" aria-live="polite">{notice}</div>
    </>
  );

  if (state.phase === "lobby") {
    return (
      <main className="brume phone stack">
        <Header />
        {top}
        <h1 className="br-title">Nuit de Brume</h1>
        {mine ? (
          <>
            <p>La lentille du phare a été volée, et c’est toi qui enquêtes. Choisis ton enquêteur :</p>
            <div className="br-roles">
              {DETECTIVES.map((suspect) => {
                const owner = brume.players.find((player) => player.role === suspect.id);
                return (
                  <button key={suspect.id} className={owner?.name === user ? "picked" : ""} style={{ "--role": suspect.color }} disabled={busy || Boolean(owner)} aria-pressed={owner?.name === user} onClick={() => act("role", { role: suspect.id })}>
                    <Portrait id={suspect.id} />
                    <b>{suspect.name}</b>
                    <span className="small">{owner ? (owner.name === user ? "C’est toi" : owner.name) : suspect.job}</span>
                  </button>
                );
              })}
            </div>
            <button className="ghost" onClick={() => setReplay(true)}>▶ Voir les règles en vidéo (1 min)</button>
            {replay && <FilmReplay onClose={() => setReplay(false)} />}
            {isHost
              ? <button onClick={() => control("start")} disabled={busy || brume.players.length < 2}>{brume.players.length < 2 ? "Il faut au moins 2 joueurs" : "Lancer l’enquête"}</button>
              : <p className="center">En attente de l’hôte…</p>}
            <button className="ghost" onClick={leave} disabled={busy}>{isHost ? "Annuler la partie" : "Quitter la partie"}</button>
            {hostPanel}
          </>
        ) : (
          <>
            <p>{brume.players.length >= DETECTIVES.length ? "Les six enquêteurs sont déjà pris. Tu peux suivre l’enquête sur la TV." : "Entrée dans la partie…"}</p>
            <a className="button ghost" href="/">Retour à l’accueil</a>
          </>
        )}
      </main>
    );
  }

  if (phase === "intro") {
    const left = state.paused ? brume.remaining : brume.deadline - now;
    return (
      <main className="brume phone stack">
        {top}
        <p className="center">Les règles, en même temps que sur la TV</p>
        <Film elapsed={Math.max(0, brume.total - left)} />
        {isHost && !state.paused && <button onClick={() => control("next")} disabled={busy}>Passer, on connaît les règles ▶</button>}
        {hostPanel}
      </main>
    );
  }

  // What this player knows for sure: { [card]: { short, long } }.
  const facts = {};
  for (const id of brume.open) facts[id] = { short: "visible", long: "face visible" };
  for (const { card, from } of secret?.seen ?? []) facts[card] = { short: "vu", long: `chez ${from}` };
  for (const id of secret?.hand ?? []) facts[id] = { short: "à toi", long: "ta carte" };

  const here = mine ? brume.pos[mine.role] : null;
  const locked = busy || state.paused;
  const canAsk = myTurn && phase === "ask";
  const flash = secret?.seen.findLast((seen) => seen.how === "flash");
  const flashed = myTurn && phase === "move" && brume.flash?.player === user && brume.dice?.values[0] === brume.dice?.values[1] && flash;
  const steps = brume.dice ? brume.dice.values[0] + brume.dice.values[1] : 0;
  const targets = myTurn && phase === "move" ? destinations(here, steps) : null;

  const play = !mine ? (
    <section className="br-panel"><h2>Mode spectateur</h2><p>C’est au tour de <b>{brume.turn}</b>. Tout se passe sur la TV.</p></section>
  ) : mustShow ? (
    <section className="br-panel br-urgent">
      <h2>{brume.ask.by} vérifie une hypothèse</h2>
      <p>« {cardOf(brume.ask.cards[0]).name}, {cardOf(brume.ask.cards[1]).name}, {cardOf(brume.ask.cards[2]).name} ? » Ce n’est pas toi qu’on accuse : tu as une de ces cartes, tu dois donc en montrer une. Seulement {brume.ask.by} et toi la verrez.</p>
      <div className="br-trio">{(secret?.choices ?? []).map((id) => <Card key={id} id={id} disabled={locked} onClick={() => act("show", { card: id })} />)}</div>
    </section>
  ) : !myTurn ? (
    <section className="br-panel">
      <h2>{mine.out ? "Tu n’enquêtes plus" : `Au tour de ${brume.turn}`}</h2>
      <p>{mine.out ? "Ton accusation était fausse. Garde ton téléphone : tu dois encore montrer tes cartes quand on les cite." : `Regarde la TV et complète ton carnet. Si ${brume.turn} cite une de tes cartes, ton téléphone te demandera de la montrer.`}</p>
    </section>
  ) : (
    <>
      {phase === "roll" && (
        <section className="br-panel br-urgent">
          <h2>À toi de jouer !</h2>
          <p>Lance les dés pour rejoindre un lieu et y faire une hypothèse.</p>
          <Dice dice={null} />
          <button className="br-roll" onClick={() => act("roll")} disabled={locked}>Lancer les dés</button>
          {placeOf(here)?.dock && (
            <div className="br-ferry">
              <span>ou prendre le bac vers</span>
              {PLACES.filter((place) => place.dock && place.id !== here).map((place) => (
                <button key={place.id} className="ghost" disabled={locked} onClick={() => act("ferry", { place: place.id })}>⛴️ {place.name}</button>
              ))}
            </div>
          )}
        </section>
      )}
      {phase === "move" && (
        <section className="br-panel">
          <div className="br-rolled"><Dice dice={brume.dice} /><h2>{steps} pas</h2></div>
          <p>Touche le lieu où aller. Vise un lieu qui n’est pas encore rayé dans ton carnet.</p>
          {flashed && <HiddenCard key={flash.card} id={flash.card} label={`Un éclair ! Vois une carte de ${flash.from}`} />}
          <Board brume={brume} compact targets={targets} onPlace={locked ? undefined : (place) => act("move", { place })} />
          <div className="br-targets">
            {targets.map((target) => (
              <button key={target.id} className={target.reached ? "" : "ghost"} disabled={locked} onClick={() => act("move", { place: target.id })}>
                <span>{placeOf(target.id).icon} {placeOf(target.id).name}</span>
                <small>{target.reached ? "tu y arrives" : `il restera ${target.left} pas`}</small>
              </button>
            ))}
          </div>
        </section>
      )}
      {phase === "show" && <section className="br-panel"><h2>Question posée</h2><p><b>{brume.ask.holder}</b> choisit une carte à te montrer…</p></section>}
      {phase === "wrap" && secret?.shown && brume.ask?.status === "shown" && (
        <section className="br-panel br-urgent">
          <h2>{secret.shown.from} te montre une carte</h2>
          <HiddenCard key={brume.ask.id} id={secret.shown.card} label="Touche pour la retourner, à l’abri des regards" />
          <p>Elle n’est donc pas dans le coffre. Ton carnet l’a déjà rayée.</p>
        </section>
      )}
      {phase === "wrap" && brume.ask?.status === "nobody" && (
        <section className="br-panel br-urgent"><h2>Personne ne te contredit</h2><p>Aucun autre joueur n’a ces trois cartes. Celles que tu n’as pas en main sont donc dans le coffre !</p></section>
      )}
      {phase === "wrap" && !brume.ask && <section className="br-panel"><h2>En chemin</h2><p>Tu continueras au prochain tour.</p></section>}
      {canAsk && isPlace(here) && !accusing && (
        <>
          <Ask key={brume.round} here={here} facts={facts} marks={marks} busy={locked} onSend={act} />
        </>
      )}
      {(phase === "wrap" || phase === "ask") && !accusing && (
        <button className={phase === "wrap" ? "" : "ghost"} onClick={() => act("done")} disabled={locked}>Finir mon tour</button>
      )}
      {["roll", "ask", "wrap"].includes(phase) && (accusing
        ? <Accuse facts={facts} marks={marks} busy={locked} onSend={act} onClose={() => setAccusing(false)} />
        : <button className="ghost" onClick={() => setAccusing(true)}>Je connais la solution…</button>)}
    </>
  );

  return (
    <main className="brume phone stack br-pad">
      <div className="br-me">
        {mine && <Portrait id={mine.role} />}
        <p><b>{user}</b><span className="small">{mine ? characterOf(mine.role).name : "spectateur"}{here && isPlace(here) ? ` · ${placeOf(here).name}` : ""}</span></p>
        <button className="ghost small-button" onClick={quit} disabled={busy}>Quitter</button>
      </div>
      {top}
      {state.paused ? <p className="notice">⏸ Pause par l’hôte…</p> : null}
      <TimerBar deadline={brume.deadline} total={brume.total} paused={state.paused} remaining={brume.remaining} vibrate={myTurn || mustShow} questionId={`${brume.round}-${phase}`} />
      {mine && (
        <nav className="br-tabs" aria-label="Écrans">
          {[["play", "Enquête"], ["notes", "Carnet"], ["hand", "Mes cartes"], ["rules", "Règles"]].map(([id, label]) => (
            <button key={id} aria-pressed={tab === id} className={tab === id ? "picked" : ""} onClick={() => setTab(id)}>{label}{id === "play" && tab !== "play" && (myTurn || mustShow) ? " •" : ""}</button>
          ))}
        </nav>
      )}
      {tab === "play" && (
        <>
          {myTurn && <ol className="br-steps">{STEPS.map(([id, label]) => <li key={id} className={id === (phase === "show" ? "ask" : phase) ? "on" : ""}>{label}</li>)}</ol>}
          {play}
          <section className="br-panel br-log">
            <h3>Dernières nouvelles</h3>
            <ol>{[...brume.log].reverse().slice(0, 4).map((line) => <li key={line.id}><span aria-hidden="true">{line.icon}</span> {line.text}</li>)}</ol>
          </section>
        </>
      )}
      {tab === "rules" && (
        <section className="br-panel">
          <h2>Comment on joue</h2>
          {RULES}
          <button onClick={() => setReplay(true)}>▶ Revoir la vidéo</button>
          <button className="ghost" onClick={sound.toggle} aria-pressed={sound.on}>{sound.on ? "🔊 Son activé" : "🔇 Activer le son"}</button>
        </section>
      )}
      {replay && <FilmReplay onClose={() => setReplay(false)} />}
      {tab === "notes" && <Notebook facts={facts} marks={marks} cycle={cycle} />}
      {tab === "hand" && (
        <section className="stack">
          <button className="ghost" onClick={() => setHandOpen((open) => !open)} aria-pressed={handOpen}>{handOpen ? "Cacher mes cartes" : "Montrer mes cartes (vérifie que personne ne regarde)"}</button>
          {handOpen && <div className="br-hand">{(secret?.hand ?? []).map((id) => <Card key={id} id={id} />)}</div>}
        </section>
      )}
      {hostPanel}
    </main>
  );
}
