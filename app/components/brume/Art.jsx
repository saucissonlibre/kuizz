import { cardOf, characterOf } from "../../../lib/game/brume/board.js";

const INK = "#0c2229";

// Every face shares one bust; hair, hats and details make the character.
const FACES = {
  neree: {
    skin: "#e8b48c",
    back: null,
    front: (
      <>
        <path d="M17 38c0 16 7 22 15 22s15-6 15-22c-4 5-9 4-15 4s-11 1-15-4z" fill="#f2efe6" />
        <path d="M16 26c0-13 7-18 16-18s16 5 16 18z" fill="#1d7d72" />
        <rect x="14" y="23" width="36" height="7" rx="3.5" fill="#35c9b4" />
        <circle cx="32" cy="7" r="4" fill="#f2efe6" />
      </>
    ),
    mouth: "M28 45q4 3 8 0",
  },
  odile: {
    skin: "#8a5a3c",
    back: <path d="M12 46c-4-26 6-38 20-38s24 12 20 38l-8 4V28H20v22z" fill="#2b2150" />,
    front: (
      <>
        <path d="M15 28C16 12 26 8 34 9c10 1 15 9 15 19-8-2-13-6-16-11-3 6-9 10-18 11z" fill="#2b2150" />
        <path d="M37 8l-5 9h5l-4 9 10-12h-5l4-6z" fill="#ffd25e" />
        <g fill="none" stroke="#c9beff" strokeWidth="2"><circle cx="25" cy="34" r="5.5" /><circle cx="39" cy="34" r="5.5" /><path d="M30.5 34h3" /></g>
      </>
    ),
    mouth: "M28 44q4 3 8 0",
  },
  basile: {
    skin: "#f0bf9b",
    back: null,
    front: (
      <>
        <path d="M8 29c7-3 9-21 24-21s17 18 24 21c-14 3-34 3-48 0z" fill="#ff7a52" />
        <path d="M14 27c10 3 26 3 36 0" stroke="#a83d1f" strokeWidth="2.5" fill="none" />
        <path d="M32 41c-4-3-11-1-13 4 5 2 10 1 13-1 3 2 8 3 13 1-2-5-9-7-13-4z" fill="#7a3a1f" />
      </>
    ),
    mouth: "M29 47q3 2 6 0",
  },
  zelie: {
    skin: "#f6d0b5",
    back: <circle cx="32" cy="9" r="8" fill="#b3265f" />,
    front: (
      <>
        <path d="M15 32c-1-14 7-20 17-20s18 6 17 20c-5-3-7-8-8-12-6 4-16 5-20 4-1 3-3 6-6 8z" fill="#b3265f" />
        <path d="M14 42l1.5 3 3.5.5-2.5 2.5.5 3.5-3-1.5-3 1.5.5-3.5L9 45.5l3.5-.5zM50 42l1.5 3 3.5.5-2.5 2.5.5 3.5-3-1.5-3 1.5.5-3.5-2.5-2.5 3.5-.5z" fill="#ffd25e" />
        <circle cx="22" cy="40" r="2.5" fill="#ff8fc7" /><circle cx="42" cy="40" r="2.5" fill="#ff8fc7" />
      </>
    ),
    mouth: "M27 43q5 5 10 0",
  },
  gaspard: {
    skin: "#6f452c",
    back: null,
    front: (
      <>
        <path d="M12 23c-1-10 10-16 23-14 11 1 18 7 16 14-12-3-27-3-39 0z" fill="#e9dcc3" />
        <path d="M34 9l2-5" stroke="#e9dcc3" strokeWidth="3" strokeLinecap="round" />
        <path d="M27 48q5-3 10 0c0 6-2 9-5 9s-5-3-5-9z" fill="#2a1a10" />
        <path d="M20 29l7 1M37 30l7-1" stroke="#2a1a10" strokeWidth="2.5" strokeLinecap="round" />
      </>
    ),
    mouth: "M28 44q4 2 8 0",
  },
  iris: {
    skin: "#d79a6c",
    back: null,
    front: (
      <>
        <g fill="#7d3b1c"><circle cx="19" cy="22" r="7" /><circle cx="27" cy="14" r="8" /><circle cx="38" cy="14" r="8" /><circle cx="46" cy="22" r="7" /><circle cx="16" cy="31" r="5" /><circle cx="48" cy="31" r="5" /><path d="M18 18h28v9H18z" /></g>
        <circle cx="39" cy="34" r="6.5" fill="none" stroke="#ffd25e" strokeWidth="2" /><path d="M45 37q4 8 1 16" stroke="#ffd25e" strokeWidth="1.2" fill="none" />
      </>
    ),
    mouth: "M27 44q4 4 9 1",
  },
};

// The detectives: animals in yellow oilskins, not to be mistaken for the suspects.
const eyes = (y, dx, r = 3) => <><circle cx={32 - dx} cy={y} r={r} fill={INK} /><circle cx={32 + dx} cy={y} r={r} fill={INK} /><circle cx={33 - dx} cy={y - 1} r="1" fill="#fff" /><circle cx={33 + dx} cy={y - 1} r="1" fill="#fff" /></>;
const ANIMALS = {
  loutre: (
    <>
      <circle cx="16" cy="20" r="5" fill="#7a4e33" /><circle cx="48" cy="20" r="5" fill="#7a4e33" /><ellipse cx="32" cy="30" rx="19" ry="18" fill="#8d5c3d" />
      <ellipse cx="32" cy="38" rx="13" ry="9" fill="#ecd3b4" />{eyes(27, 8)}<ellipse cx="32" cy="33" rx="4.5" ry="3" fill={INK} />
      <path d="M32 36v3q-4 4-7 1M32 39q4 4 7 1M20 37l-10-2M20 40l-9 2M44 37l10-2M44 40l9 2" stroke={INK} strokeWidth="1.5" fill="none" strokeLinecap="round" />
    </>
  ),
  hibou: (
    <>
      <path d="M13 9l12 7h14l12-7-2 23q-2 17-17 17T15 32z" fill="#7d6242" /><circle cx="23" cy="28" r="10" fill="#f5e7c6" /><circle cx="41" cy="28" r="10" fill="#f5e7c6" />
      <circle cx="23" cy="28" r="5.5" fill="#ffb52e" /><circle cx="41" cy="28" r="5.5" fill="#ffb52e" />{eyes(28, 9)}<path d="M28 33h8l-4 8z" fill="#e8792b" />
    </>
  ),
  renard: (
    <>
      <path d="M12 6l14 10h12L52 6l-1 22L32 49 13 28z" fill="#e8692c" /><path d="M16 12l7 7-7 5zM48 12l-7 7 7 5z" fill="#3a2119" />
      <path d="M14 29q12-1 18 10 6-11 18-10L32 49z" fill="#fff3e2" />{eyes(27, 8, 2.6)}<circle cx="32" cy="46" r="3.6" fill={INK} />
    </>
  ),
  chat: (
    <>
      <path d="M13 7l13 9h12l13-9v24q-2 17-19 17T13 31z" fill="#59616f" /><path d="M17 14l6 5-6 5zM47 14l-6 5 6 5z" fill="#f0a9b8" /><path d="M32 16v8M26 17v5M38 17v5" stroke="#343a46" strokeWidth="3" strokeLinecap="round" />
      <ellipse cx="24" cy="30" rx="5" ry="5.5" fill="#d8f06a" /><ellipse cx="40" cy="30" rx="5" ry="5.5" fill="#d8f06a" /><path d="M24 26v8M40 26v8" stroke={INK} strokeWidth="2.5" strokeLinecap="round" />
      <path d="M29.5 36h5L32 39z" fill="#f0a9b8" /><path d="M32 39q-3 5-6 2M32 39q3 5 6 2M18 37l-9-1M18 40l-8 3M46 37l9-1M46 40l8 3" stroke="#fff" strokeWidth="1.3" fill="none" strokeLinecap="round" />
    </>
  ),
  mouette: (
    <>
      <path d="M15 48V28q0-18 17-18t17 18v20z" fill="#fff" /><path d="M31 10q1-6 6-6-2 3 0 7z" fill="#fff" />{eyes(26, 9)}
      <path d="M22 31q10-7 20 0l-6 10q-4 5-8 0z" fill="#ffae2b" /><path d="M23 32q9 5 18 0" stroke="#b8650d" strokeWidth="1.5" fill="none" /><circle cx="33" cy="41" r="2" fill="#d2452f" />
    </>
  ),
  crapaud: (
    <>
      <circle cx="19" cy="17" r="9" fill="#5f9a3b" /><circle cx="45" cy="17" r="9" fill="#5f9a3b" /><ellipse cx="32" cy="33" rx="23" ry="16" fill="#6cac44" /><ellipse cx="32" cy="42" rx="16" ry="6" fill="#cfe39a" />
      <circle cx="19" cy="17" r="5.5" fill="#fff" /><circle cx="45" cy="17" r="5.5" fill="#fff" />{eyes(17, 13)}
      <path d="M15 34q17 10 34 0" stroke={INK} strokeWidth="2" fill="none" strokeLinecap="round" /><circle cx="29" cy="28" r="1.2" fill={INK} /><circle cx="35" cy="28" r="1.2" fill={INK} />
    </>
  ),
};

export function Face({ id }) {
  const { color } = characterOf(id);
  if (ANIMALS[id]) {
    return (
      <g>
        <circle cx="32" cy="32" r="32" fill={INK} /><circle cx="32" cy="32" r="32" fill={color} opacity="0.5" />
        <path d="M7 55q6-11 25-11t25 11a32 32 0 0 1-50 0z" fill="#ffd25e" />
        {ANIMALS[id]}
        <path d="M22 47l10 6 10-6" stroke="#b98a16" strokeWidth="3" fill="none" strokeLinecap="round" />
      </g>
    );
  }
  const face = FACES[id];
  return (
    <g>
      <circle cx="32" cy="32" r="32" fill={INK} />
      <circle cx="32" cy="32" r="32" fill={color} opacity="0.35" />
      {face.back}
      <path d="M8 55c5-7 14-8 24-8s19 1 24 8a32 32 0 0 1-48 0z" fill={color} />
      <rect x="27" y="42" width="10" height="11" rx="4" fill={face.skin} />
      <ellipse cx="32" cy="34" rx="14.5" ry="16" fill={face.skin} />
      <circle cx="26" cy="34" r="2" fill={INK} /><circle cx="39" cy="34" r="2" fill={INK} />
      {face.front}
      <path d={face.mouth} stroke={INK} strokeWidth="1.8" strokeLinecap="round" fill="none" />
    </g>
  );
}

export function Portrait({ id, className = "" }) {
  return (
    <svg viewBox="-2 -2 68 68" className={`br-portrait ${className}`} aria-hidden="true">
      <Face id={id} />
      <circle cx="32" cy="32" r="32" fill="none" stroke={characterOf(id).color} strokeWidth="3" />
    </svg>
  );
}

const lit = "#ffd25e";
// Drawn around (0, 0), about 100 wide, standing on y = 28.
const BUILDINGS = {
  port: (
    <>
      <path d="M-46 28h70v7h-70zM-40 35v10M-20 35v10M2 35v10" stroke="#5a3b27" strokeWidth="5" fill="#8a5c3c" />
      <path d="M-34-4h34v32h-34z" fill="#c4543a" /><path d="M-40-2l23-20L6-2z" fill="#6b2a1d" /><path d="M-23 8h12v20h-12z" fill={lit} />
      <path d="M22 26h32l-7 13H29z" fill="#f2efe6" /><path d="M38 26V-14l15 32H38z" fill="#35c9b4" /><path d="M36 26V-14" stroke="#5a3b27" strokeWidth="3" />
    </>
  ),
  moulin: (
    <>
      <path d="M-18 30l6-50h24l6 50z" fill="#f2e6cc" /><path d="M-14-19Q0-40 14-19z" fill="#8a3f2c" /><path d="M-6 12h12v18H-6z" fill="#5a3b27" /><circle cx="0" cy="-2" r="5" fill={lit} />
      <g className="br-sails" transform="translate(0 -20)"><g><path d="M0 0v-36h9v28zM0 0h36v9H8zM0 0v36h-9V8zM0 0h-36v-9h28z" fill="#fffaf0" stroke="#5a3b27" strokeWidth="1.5" /></g></g>
    </>
  ),
  serre: (
    <>
      <path d="M-42 28V4Q-42-26 0-26T42 4v24z" fill="#9fdcc4" stroke="#24594d" strokeWidth="3" />
      <path d="M-20 28v-49M0 28v-54M20 28v-49M-42 4h84" stroke="#24594d" strokeWidth="2" />
      <path d="M-31 28V10m0 9q-7 0-6-8m6 4q7 0 6-7M10 28V2m0 14q-8 0-7-9m7 5q8 0 7-9" stroke="#2f7a45" strokeWidth="5" strokeLinecap="round" fill="none" />
    </>
  ),
  station: (
    <>
      <path d="M-34 0h48v28h-48z" fill="#dfe5ea" /><path d="M-26 8h12v11h-12zM-6 8h12v11H-6z" fill={lit} /><path d="M-38-4h56v6h-56z" fill="#5464a8" />
      <path d="M-10-4v-12" stroke="#33406f" strokeWidth="4" /><path d="M-30-30a21 21 0 0 0 36 12z" fill="#8f7bff" /><path d="M-12-24l9-12" stroke="#33406f" strokeWidth="3" />
      <path d="M32 28v-56" stroke="#33406f" strokeWidth="3" /><path d="M32-28l20 5-20 6z" fill="#ff7a52" />
    </>
  ),
  cafe: (
    <>
      <path d="M-38-8h76v36h-76z" fill="#6e4630" /><path d="M-30 6h26v14h-26z" fill={lit} /><path d="M8 4h16v24H8z" fill="#3d2417" />
      <path d="M-44-10h88l-5 12h-78z" fill="#f2efe6" /><path d="M-32-10h14l-2 12h-14zM-4-10H9L8 2H-5zM24-10h14l3 12H26z" fill="#ff7a52" />
      <path d="M-12-30h22v9a9 9 0 0 1-9 9h-4a9 9 0 0 1-9-9z" fill="#fff" /><path d="M10-28q9 0 7 6t-9 4" stroke="#fff" strokeWidth="3" fill="none" /><path d="M-5-34q-4-5 0-9M4-34q-4-5 0-9" stroke="#fff" strokeWidth="2.5" fill="none" strokeLinecap="round" />
    </>
  ),
  grotte: (
    <>
      <path d="M-48 28q-4-30 14-36 5-22 26-20 24-10 36 12 20 6 18 44z" fill="#6b7580" /><path d="M-34-8q12-2 16 8M28-16q-12 2-14 10" stroke="#8d98a3" strokeWidth="4" fill="none" strokeLinecap="round" />
      <path d="M-20 28q-2-32 20-32t20 32z" fill="#141c24" /><path d="M-9-2l3 9 4-10zM4-3l3 8 4-6z" fill="#6b7580" /><circle cx="-5" cy="15" r="2.2" fill={lit} /><circle cx="5" cy="15" r="2.2" fill={lit} />
    </>
  ),
  foire: (
    <>
      <path d="M12-10L-6 30M12-10l18 40" stroke="#33406f" strokeWidth="4" />
      <g className="br-wheel" transform="translate(12 -10)"><g><circle r="29" fill="none" stroke="#ff8fc7" strokeWidth="4" /><path d="M-29 0h58M0-29v58M-20-20l40 40M20-20l-40 40" stroke="#ffd6ea" strokeWidth="2" /><g fill={lit}><circle cx="29" r="5" /><circle cx="-29" r="5" /><circle cy="29" r="5" /><circle cy="-29" r="5" /></g><g fill="#35c9b4"><circle cx="20" cy="20" r="5" /><circle cx="-20" cy="20" r="5" /><circle cx="20" cy="-20" r="5" /><circle cx="-20" cy="-20" r="5" /></g></g></g>
      <path d="M-50 30V12h32v18z" fill="#f2efe6" /><path d="M-54 13l20-18 20 18z" fill="#ff7a52" /><path d="M-38 30V18h8v12z" fill="#33406f" />
    </>
  ),
  crique: (
    <>
      <path d="M-46 26Q-30-6 2-2q34-2 46 28-46 14-94 0z" fill="#4fb3bd" /><path d="M-32 20q8-6 16 0t16 0 16 0 16 0" stroke="#c9f0ee" strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d="M20 4q10-24-4-40" stroke="#8a5c3c" strokeWidth="5" fill="none" /><path d="M16-36q-22-8-26 10 12-10 26-10zM16-36q24-10 28 8-14-10-28-8zM16-36q-10 12-4 24 6-12 4-24z" fill="#4c9a5a" />
      <path d="M-26 6a12 12 0 0 1 24 0l-12 8z" fill="#ffd6c2" stroke="#d98663" strokeWidth="2" />
    </>
  ),
};

export function Building({ id }) {
  return <g>{BUILDINGS[id]}</g>;
}

// A playing card, the same on the TV and on phones.
export function Card({ id, note, onClick, picked, disabled, small = false }) {
  const card = cardOf(id);
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      className={`br-card kind-${card.kind} ${picked ? "picked" : ""} ${small ? "small-card" : ""}`}
      onClick={onClick}
      disabled={onClick ? disabled : undefined}
      aria-pressed={onClick ? Boolean(picked) : undefined}
    >
      <span className="br-card-art" aria-hidden="true">
        {card.kind === "suspect" ? <Portrait id={id} /> : card.kind === "place" ? <svg viewBox="-60 -50 120 100"><Building id={id} /></svg> : card.icon}
      </span>
      <b>{card.name}</b>
      {note && <span className="br-card-note">{note}</span>}
    </Tag>
  );
}
