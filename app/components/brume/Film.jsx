"use client";

import { useEffect, useState } from "react";
import { DETECTIVES, SUSPECTS } from "../../../lib/game/brume/board.js";
import { FILM, FILM_MS, sceneAt } from "../../../lib/game/brume/film.js";
import { Building, Card, Face, Portrait } from "./Art.jsx";
import Dice from "./Dice.jsx";
import { play } from "./sounds.js";

const TRIO = ["zelie", "aimant", "moulin"];

function Chest() {
  return (
    <svg viewBox="0 0 160 110" className="br-chest" aria-hidden="true">
      <path d="M12 48h136v54H12z" fill="#8a5c3c" /><path d="M12 48q0-38 38-38h60q38 0 38 38z" fill="#6b4329" />
      <path d="M34 11v91M126 11v91M12 48h136" stroke="#e6b93f" strokeWidth="7" /><rect x="66" y="38" width="28" height="30" rx="4" fill="#ffd25e" /><path d="M80 48v10" stroke="#0c2229" strokeWidth="6" strokeLinecap="round" />
    </svg>
  );
}

const Group = ({ title, list }) => (
  <div className="br-film-group">
    <b>{title}</b>
    <div>{list.map(({ id }) => <Portrait key={id} id={id} />)}</div>
  </div>
);

const Trail = () => (
  <svg viewBox="0 0 520 150" className="br-film-trail" aria-hidden="true">
    <path d="M40 90H420" stroke="#3f3a2b" strokeWidth="9" opacity="0.5" />
    {[40, 115, 190, 265, 340].map((x) => <circle key={x} cx={x} cy="90" r="13" fill="#fbf0d2" stroke="#3f3a2b" strokeWidth="3" />)}
    <g transform="translate(450 78) scale(1.25)"><Building id="moulin" /></g>
    <g className="br-film-walk"><g transform="translate(12 56) scale(0.88)"><Face id="loutre" /></g></g>
  </svg>
);

const ART = {
  vol: () => (
    <svg viewBox="0 0 400 230" aria-hidden="true">
      <path d="M0 200q50-16 100 0t100 0 100 0 100 0v30H0z" fill="#2f7f8a" /><ellipse cx="200" cy="198" rx="92" ry="22" fill="#6f9a66" />
      <path d="M180 192l8-108h24l8 108z" fill="#f7f1e3" /><path d="M183 156l2-26h30l2 26zM186 112l2-24h24l2 24z" fill="#d2452f" />
      <path d="M186 52h28v32h-28z" className="br-film-lamp" /><path d="M180 52l20-22 20 22zM178 82h44v7h-44z" fill="#7a2617" />
      <path d="M214 60l170-38v84zM186 60L16 22v84z" className="br-film-light" />
      <text x="200" y="82" textAnchor="middle" className="br-film-gone">?</text>
    </svg>
  ),
  roles: () => <><Group title="Vous : les enquêteurs" list={DETECTIVES} /><Group title="Eux : les suspects" list={SUSPECTS} /></>,
  coffre: () => <><div className="br-film-cards drop">{TRIO.map((id) => <Card key={id} id={id} />)}</div><Chest /></>,
  mains: () => (
    <>
      <div className="br-film-cards deal">{["basile", "savon", "grotte"].map((id) => <Card key={id} id={id} />)}</div>
      <ul className="br-film-notes"><li className="off">Basile Crabot</li><li className="off">Savon noir</li><li className="off">La Grotte</li></ul>
    </>
  ),
  des: () => <><Dice dice={{ id: 1, values: [2, 3] }} /><Trail /></>,
  hypothese: () => (
    <>
      <Portrait id="loutre" className="br-film-face" />
      <div className="br-film-say"><p>« C’est Zélie, avec l’aimant géant, et c’est caché ici, au Moulin ! »</p><div className="br-film-cards deal">{TRIO.map((id) => <Card key={id} id={id} small />)}</div></div>
    </>
  ),
  montrer: () => (
    <>
      <div className="br-film-who"><Portrait id="hibou" /><b>Rien à montrer</b></div>
      <div className="br-film-who late"><Portrait id="renard" /><b>J’en ai une !</b></div>
      <div className="br-film-secret"><Card id="aimant" /></div>
      <div className="br-film-who"><Portrait id="loutre" /><b>Merci, je raye</b></div>
    </>
  ),
  accuser: () => <><div className="br-film-cards deal">{["odile", "parapluie", "crique"].map((id) => <Card key={id} id={id} />)}</div><p className="br-film-stamp">J’accuse !</p></>,
};

const EFFECTS = { vol: "horn", coffre: "knock", mains: "card", des: "dice", hypothese: "ask", montrer: "card", accuser: "win" };

// `elapsed`: how far into the film, in milliseconds. `loud`: reads the text aloud.
export function Film({ elapsed, loud = false }) {
  const scene = sceneAt(elapsed);
  const Art = ART[scene.id];
  useEffect(() => {
    if (!loud) return undefined;
    if (EFFECTS[scene.id]) play(EFFECTS[scene.id]);
    const voice = window.speechSynthesis;
    if (!voice) return undefined;
    const line = new SpeechSynthesisUtterance(scene.text);
    line.lang = "fr-FR";
    line.rate = 1.08;
    const t = setTimeout(() => voice.speak(line), 350);
    return () => {
      clearTimeout(t);
      voice.cancel();
    };
  }, [scene.id, loud]);
  return (
    <div className="br-film">
      <div className={`br-scene scene-${scene.id}`} key={scene.id}><Art /></div>
      <p className="br-caption">{scene.text}</p>
      <div className="br-film-dots" aria-label={`Scène ${scene.index + 1} sur ${FILM.length}`}>{FILM.map(({ id }, i) => <i key={id} className={i <= scene.index ? "on" : ""} />)}</div>
    </div>
  );
}

// The film on demand, from the lobby or during the game.
export function FilmReplay({ onClose }) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const t = setInterval(() => setElapsed(Date.now() - start), 200);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (elapsed >= FILM_MS) onClose();
  }, [elapsed >= FILM_MS]);
  return <div className="br-replay" role="dialog" aria-label="Les règles en vidéo"><Film elapsed={elapsed} loud /><button onClick={onClose}>Fermer</button></div>;
}
