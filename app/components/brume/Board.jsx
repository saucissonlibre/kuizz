"use client";

import { useEffect, useRef, useState } from "react";
import { LIGHTHOUSE, NEIGHBOURS, NODES, PLACES, characterOf } from "../../../lib/game/brume/board.js";
import { Building, Face } from "./Art.jsx";

const STEP_MS = 280;
const EDGES = Object.entries(NEIGHBOURS).flatMap(([a, list]) => list.filter((b) => a < b).map((b) => [NODES[a], NODES[b]]));
const STEPS = Object.values(NODES).filter((node) => !node.place && node.id !== "phare");
const COAST = "M95 250C40 150 110 70 215 75 300 10 420 15 505 35 620 5 740 15 800 80 930 75 975 190 935 300 985 400 960 540 845 560 760 625 640 630 545 605 440 645 300 640 225 585 90 600 20 500 65 400 45 350 70 300 95 250z";

// Pawns walk along the last trip step by step; everything else is where the server says.
function usePositions(pos, trip) {
  const last = useRef(trip?.id ?? 0);
  const [walking, setWalking] = useState(null);
  useEffect(() => {
    if (!trip || trip.id === last.current) return undefined;
    last.current = trip.id;
    if (trip.path.length < 2) return undefined;
    let i = 0;
    setWalking({ role: trip.role, node: trip.path[0] });
    const t = setInterval(() => {
      i += 1;
      if (i >= trip.path.length) {
        clearInterval(t);
        setWalking(null);
      } else setWalking({ role: trip.role, node: trip.path[i] });
    }, STEP_MS);
    return () => {
      clearInterval(t);
      setWalking(null);
    };
  }, [trip?.id]);
  return walking ? { ...pos, [walking.role]: walking.node } : pos;
}

export default function Board({ brume, targets = null, onPlace, compact = false }) {
  const positions = usePositions(brume.pos, brume.trip);
  const turnRole = brume.players.find((player) => player.name === brume.turn)?.role;
  const spots = {};
  for (const { role } of brume.players) (spots[positions[role] ?? "phare"] ??= []).push(role);

  return (
    <svg className="br-board" viewBox="0 0 1000 650" role={onPlace ? "group" : "img"} aria-label="Plateau : l’île et ses huit lieux">
      <defs>
        <radialGradient id="br-sand" cx="50%" cy="48%" r="60%"><stop offset="0" stopColor="#8fb074" /><stop offset="0.62" stopColor="#6f9a66" /><stop offset="1" stopColor="#5b8a5f" /></radialGradient>
        <linearGradient id="br-beam"><stop offset="0" stopColor="#ffe89a" stopOpacity="0.75" /><stop offset="1" stopColor="#ffe89a" stopOpacity="0" /></linearGradient>
        <filter id="br-blur"><feGaussianBlur stdDeviation="22" /></filter>
        <clipPath id="br-island"><path d={COAST} /></clipPath>
      </defs>
      <path d={COAST} fill="none" stroke="#2f7f8a" strokeWidth="46" opacity="0.35" />
      <path d={COAST} fill="none" stroke="#6fc3c4" strokeWidth="20" opacity="0.4" />
      <path d={COAST} fill="url(#br-sand)" stroke="#ecd9a6" strokeWidth="13" />
      <g clipPath="url(#br-island)" fill="#4a7a52" opacity="0.55">
        {[[250, 150], [280, 465], [735, 170], [745, 520], [500, 130], [498, 515], [225, 335], [780, 325]].map(([x, y]) => (
          <path key={`${x}-${y}`} d={`M${x - 22} ${y + 14}l12-26 12 26zM${x} ${y + 20}l14-32 14 32z`} />
        ))}
      </g>
      <g className="br-beam" style={{ transformOrigin: `${LIGHTHOUSE.x}px ${LIGHTHOUSE.y - 58}px` }}>
        <path d={`M${LIGHTHOUSE.x} ${LIGHTHOUSE.y - 58}l255-52v104z`} fill="url(#br-beam)" />
      </g>
      <g stroke="#3f3a2b" strokeWidth="9" opacity="0.3" strokeLinecap="round">
        {EDGES.map(([a, b]) => <path key={`${a.id}|${b.id}`} d={`M${a.x} ${a.y}L${b.x} ${b.y}`} />)}
      </g>
      {STEPS.map((node) => <circle key={node.id} cx={node.x} cy={node.y} r="10.5" fill="#fbf0d2" stroke="#3f3a2b" strokeWidth="2.5" />)}
      <g transform={`translate(${LIGHTHOUSE.x} ${LIGHTHOUSE.y})`}>
        <ellipse cy="22" rx="46" ry="20" fill="#d8c290" stroke="#3f3a2b" strokeWidth="2.5" />
        <path d="M-17 22l6-66h22l6 66z" fill="#f7f1e3" /><path d="M-15 2l1.6-17h26.8L15 2zM-12-28l1.2-14h21.6L12-28z" fill="#d2452f" />
        <path d="M-12-68h24v24h-24z" fill="#ffe89a" /><path d="M-16-68L0-84l16 16z" fill="#7a2617" /><path d="M-16-44h32" stroke="#7a2617" strokeWidth="5" />
      </g>
      {PLACES.map((place) => {
        const target = targets?.find((item) => item.id === place.id);
        const act = target && onPlace ? () => onPlace(place.id) : undefined;
        return (
          <g
            key={place.id}
            transform={`translate(${place.x} ${place.y})`}
            className={`br-place ${target ? (target.reached ? "reach" : "far") : ""}`}
            onClick={act}
            onKeyDown={act ? (event) => (event.key === "Enter" || event.key === " ") && act() : undefined}
            role={act ? "button" : undefined}
            tabIndex={act ? 0 : undefined}
            aria-label={act ? place.name : undefined}
          >
            <circle r="60" className="br-halo" />
            <g transform="translate(0 -8)"><Building id={place.id} /></g>
            <g transform="translate(0 48)">
              <rect x={-place.name.length * 5.6 - 10} y="-13" width={place.name.length * 11.2 + 20} height="25" rx="5" />
              <text textAnchor="middle" y="6">{place.name}</text>
            </g>
            {place.dock && <text className="br-dock" x="40" y="-32" fontSize="24">⛴️</text>}
          </g>
        );
      })}
      {!compact && (
        <g className="br-fog" fill="#dfeef0" filter="url(#br-blur)">
          <ellipse cx="180" cy="320" rx="190" ry="28" /><ellipse cx="820" cy="385" rx="210" ry="26" /><ellipse cx="500" cy="625" rx="260" ry="26" />
        </g>
      )}
      {brume.players.map(({ role: id }) => {
        const node = NODES[positions[id] ?? "phare"];
        const group = spots[node.id];
        const at = group.indexOf(id);
        // Several pawns line up under a place, and around the lighthouse.
        const gap = compact ? 40 : 34;
        const dx = group.length > 1 || node.place || node.id === "phare" ? (at - (group.length - 1) / 2) * gap : 0;
        const dy = node.place ? 78 : node.id === "phare" ? 48 : -8;
        const size = compact ? 0.72 : 0.6;
        return (
          <g key={id} className="br-pawn" style={{ transform: `translate(${node.x + dx}px, ${node.y + dy}px)` }}>
            {id === turnRole && <circle r="27" className="br-pulse" stroke={characterOf(id).color} />}
            <g transform={`scale(${size}) translate(-32 -32)`}>
              <Face id={id} />
              <circle cx="32" cy="32" r="32" fill="none" stroke="#fff" strokeWidth="5" />
            </g>
          </g>
        );
      })}
    </svg>
  );
}
