"use client";

import { useEffect, useRef, useState } from "react";
import { DETECTIVES, SUSPECTS, cardOf, characterOf } from "../../../lib/game/brume/board.js";
import Header from "../Header.jsx";
import JoinQrCode from "../JoinQrCode.jsx";
import TimerBar from "../TimerBar.jsx";
import Board from "./Board.jsx";
import Dice from "./Dice.jsx";
import { Card, Portrait } from "./Art.jsx";
import { Film, FilmReplay } from "./Film.jsx";
import useNow from "../useNow.js";
import { play, useChange, useSound } from "./sounds.js";
import { Solution } from "./Solution.jsx";

const STEPS = [["roll", "Dés"], ["move", "Trajet"], ["ask", "Hypothèse"], ["wrap", "Fin"]];

function sentence({ phase, turn, ask, dice }) {
  if (phase === "roll") return "lance les dés sur ton téléphone";
  if (phase === "move") return `avance de ${dice.values[0] + dice.values[1]} pas au plus. Où aller ?`;
  if (phase === "ask") return "propose un voleur et un objet…";
  if (phase === "show") return `attend une carte de ${ask.holder}…`;
  if (ask?.by === turn && ask.status === "shown") return `a vu une carte de ${ask.shownBy}`;
  if (ask?.by === turn && ask.status === "nobody") return "n’a été contredit par personne !";
  return "termine son tour";
}

// What everybody in the room should hear.
function useTvSounds({ brume, final }) {
  useChange(brume?.turn ? `${brume.round}` : null, () => play("turn"));
  useChange(brume?.dice?.id, () => play("dice"));
  useChange(brume?.trip?.id, () => (brume.trip.how === "ferry" ? play("horn") : play("steps", brume.trip.path.length)));
  useChange(brume?.flash?.id, () => play("thunder"));
  useChange(brume?.accusation?.id, () => play("wrong"));
  useChange(brume?.ask && `${brume.ask.id}-${brume.ask.status}`, () => play({ asking: "ask", shown: "card", nobody: "nobody" }[brume.ask.status]));
  useChange(final ? "final" : null, () => play(final.winner ? "win" : "horn"));
}

// Something everybody should see at once: a wrong accusation, a flash of lightning.
function useMoment(brume) {
  const seen = useRef({ accusation: brume?.accusation?.id, flash: brume?.flash?.id });
  const [moment, setMoment] = useState(null);
  useEffect(() => {
    if (!brume) return undefined;
    let next = null;
    if (brume.accusation && brume.accusation.id !== seen.current.accusation) next = { kind: "accusation", ...brume.accusation };
    else if (brume.flash && brume.flash.id !== seen.current.flash) next = { kind: "flash", ...brume.flash };
    seen.current = { accusation: brume.accusation?.id, flash: brume.flash?.id };
    if (next) setMoment(next);
    return undefined;
  }, [brume?.accusation?.id, brume?.flash?.id]);
  useEffect(() => {
    if (!moment) return undefined;
    const t = setTimeout(() => setMoment(null), moment.kind === "flash" ? 2600 : 6500);
    return () => clearTimeout(t);
  }, [moment]);
  return moment;
}

export default function BrumeTv({ state, me, origin, connected, notice, busy, control, cancel, end, kick }) {
  const { brume, final } = state;
  const moment = useMoment(brume);
  const sound = useSound();
  const [replay, setReplay] = useState(false);
  const now = useNow(state.paused || state.phase !== "intro" ? 1 : null);
  useTvSounds(state);
  const soundButton = <button className="ghost small-button" onClick={sound.toggle} aria-pressed={sound.on}>{sound.on ? "🔊 Son activé" : "🔇 Activer le son"}</button>;
  const isHost = Boolean(me && state.host === me);
  const current = brume?.players.find((player) => player.name === brume.turn);

  const kickList = isHost && state.players.length > 1 && (
    <details className="host-players">
      <summary>Gérer les joueurs</summary>
      {state.players.filter((p) => p.name !== me).map((p) => (
        <div className="host-player-row" key={p.name}>
          <span>{p.name}</span>
          <button className="ghost kick-button" onClick={() => kick(p.name)} disabled={busy}>Expulser</button>
        </div>
      ))}
    </details>
  );

  if (final) {
    return (
      <main className="brume br-tv stack">
        <Header />
        <Solution final={final} />
        <a className="button ghost self-center" href="/">Retour à l’accueil</a>
      </main>
    );
  }

  if (state.phase === "lobby") {
    return (
      <main className="brume br-tv stack">
        <Header><span className="pill">{brume.players.length} / {DETECTIVES.length} joueurs</span>{soundButton}</Header>
        {replay && <FilmReplay onClose={() => setReplay(false)} />}
        {!connected && <p className="notice" role="status">Reconnexion au direct…</p>}
        <div className="notice" role="status">{notice}</div>
        <div className="br-lobby">
          <div className="stack">
            <h1 className="br-title">Nuit de Brume</h1>
            <p className="br-pitch">Cette nuit, la lentille du phare a été volée. Vous êtes les enquêteurs : trouvez qui l’a prise, avec quel objet, et où elle est cachée.</p>
            <div className="br-join">
              {origin && <JoinQrCode value={`${origin}/play?code=${state.code}`} />}
              <div>
                <b>Scanne pour rejoindre l’enquête</b>
                <p className="join-url small">{origin}/play?code={state.code}</p>
                <p className="small">De 2 à 6 joueurs. Garde ton téléphone pour toi : tes cartes y sont secrètes.</p>
              </div>
            </div>
            <button className="ghost self-center" onClick={() => setReplay(true)}>▶ Voir les règles en vidéo (1 min)</button>
            {isHost ? (
              <div className="row">
                <button onClick={() => control("start")} disabled={busy || brume.players.length < 2}>Lancer l’enquête</button>
                <button className="ghost" onClick={cancel} disabled={busy}>Annuler la soirée</button>
              </div>
            ) : <p>En attente du lancement par l’hôte ({state.host})…</p>}
            {kickList}
          </div>
          <div className="stack">
            <h2>Les enquêteurs, c’est vous</h2>
            <ul className="br-cast">
              {DETECTIVES.map((detective) => {
                const player = brume.players.find((p) => p.role === detective.id);
                return (
                  <li key={detective.id} className={player ? "taken" : ""} style={{ "--role": detective.color }}>
                    <Portrait id={detective.id} />
                    <span>{detective.name}, {detective.job}</span>
                    <span className="br-seat">{player ? player.name : "Libre"}</span>
                  </li>
                );
              })}
            </ul>
            <h2>Les six suspects</h2>
            <ul className="br-lineup">{SUSPECTS.map((suspect) => <li key={suspect.id}><Portrait id={suspect.id} /><span className="small">{suspect.name}</span></li>)}</ul>
          </div>
        </div>
      </main>
    );
  }

  if (brume.phase === "intro") {
    const left = state.paused ? brume.remaining : brume.deadline - now;
    return (
      <main className="brume br-tv br-intro">
        <Film elapsed={Math.max(0, brume.total - left)} loud={!state.paused} />
        <div className="row">
          {soundButton}
          {notice && <p className="notice" role="status">{notice}</p>}
          <span className="flex-spacer" />
          {isHost ? (
            <>
              <button className="ghost" onClick={() => control(state.paused ? "resume" : "pause")} disabled={busy}>{state.paused ? "▶ Reprendre" : "⏸ Pause"}</button>
              {!state.paused && <button onClick={() => control("next")} disabled={busy}>Passer, on connaît les règles ▶</button>}
            </>
          ) : <p>L’hôte peut passer cette vidéo.</p>}
        </div>
      </main>
    );
  }

  const { ask } = brume;
  return (
    <main className="brume br-tv br-game">
      <section className="br-table">
        <Board brume={brume} />
        {moment && (
          <div className={`br-moment ${moment.kind}`} role="status">
            {moment.kind === "flash" ? (
              <><span className="br-bolt" aria-hidden="true">⚡</span><b>Double ! {moment.player} aperçoit un indice secret</b></>
            ) : (
              <>
                <b>{moment.by} accuse… et se trompe !</b>
                <div className="br-trio">{moment.cards.map((id) => <Card key={id} id={id} />)}</div>
              </>
            )}
          </div>
        )}
        {state.paused && <div className="br-moment"><b>⏸ Pause</b></div>}
      </section>

      <aside className="br-side">
        {!connected && <p className="notice" role="status">Reconnexion au direct…</p>}
        {notice && <p className="notice" role="status">{notice}</p>}
        <section className="br-turn" style={{ "--role": characterOf(current.role).color }}>
          <Portrait id={current.role} />
          <div>
            <b className="br-name">{current.name}</b>
            <p>{sentence(brume)}</p>
          </div>
          <Dice dice={brume.dice} />
          <ol className="br-steps">{STEPS.map(([id, label]) => <li key={id} className={id === (brume.phase === "show" ? "ask" : brume.phase) ? "on" : ""}>{label}</li>)}</ol>
          <TimerBar deadline={brume.deadline} total={brume.total} paused={state.paused} remaining={brume.remaining} />
        </section>

        {ask && ask.by === brume.turn ? (
          <section className="br-panel">
            <h2>L’hypothèse de {ask.by}</h2>
            <div className="br-trio">{ask.cards.map((id) => <Card key={id} id={id} small />)}</div>
            <p>
              {ask.empty.length > 0 && <>Rien à montrer : <b>{ask.empty.join(", ")}</b>. </>}
              {ask.status === "asking" && <><b>{ask.holder}</b> choisit une carte…</>}
              {ask.status === "shown" && <><b>{ask.shownBy}</b> a montré une carte en secret.</>}
              {ask.status === "nobody" && `Personne n’a ces cartes. Soit ${ask.by} en a une, soit elles sont dans le coffre !`}
            </p>
          </section>
        ) : (
          <section className="br-panel br-log">
            <h2>Journal de l’enquête</h2>
            <ol>{[...brume.log].reverse().slice(0, 7).map((line) => <li key={line.id}><span aria-hidden="true">{line.icon}</span> {line.text}</li>)}</ol>
          </section>
        )}

        <ul className="br-players">
          {brume.players.map((player) => (
            <li key={player.name} className={`${player.name === brume.turn ? "now" : ""} ${player.out ? "out" : ""}`}>
              <Portrait id={player.role} />
              <span>{player.name}</span>
              <span className="small">{player.out ? "hors-jeu" : `${player.cards} cartes`}</span>
            </li>
          ))}
        </ul>
        {brume.open.length > 0 && <p className="small">Cartes face visible : {brume.open.map((id) => cardOf(id).name).join(", ")}</p>}
        <div className="br-host">
          {soundButton}
          {isHost && (
          <>
            {kickList}
            <button className="ghost small-button" onClick={() => control(state.paused ? "resume" : "pause")} disabled={busy}>{state.paused ? "▶ Reprendre" : "⏸ Pause"}</button>
            {!state.paused && <button className="ghost small-button" onClick={() => control("next")} disabled={busy}>Passer ▶</button>}
            <button className="ghost small-button" onClick={end} disabled={busy}>Terminer</button>
          </>
          )}
        </div>
      </aside>
    </main>
  );
}
