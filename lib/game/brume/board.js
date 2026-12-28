// « Nuit de Brume »: the island, its cast and its paths. Shared by the server
// (moves) and the screens (drawing), so nothing here may depend on Node.

export const SUSPECTS = [
  { id: "neree", name: "Nérée Falaise", job: "gardien du phare", color: "#35c9b4" },
  { id: "odile", name: "Odile Tempête", job: "météorologue", color: "#8f7bff" },
  { id: "basile", name: "Basile Crabot", job: "pêcheur de crabes", color: "#ff7a52" },
  { id: "zelie", name: "Zélie Lanterne", job: "funambule", color: "#ff8fc7" },
  { id: "gaspard", name: "Gaspard Moka", job: "torréfacteur", color: "#c99763" },
  { id: "iris", name: "Iris Boussole", job: "cartographe", color: "#a6dc4e" },
];

// The players. They are never suspects, and look nothing like them.
export const DETECTIVES = [
  { id: "loutre", name: "Plouf", job: "la loutre", color: "#4fb3e8" },
  { id: "hibou", name: "Veilleur", job: "le hibou", color: "#e6b93f" },
  { id: "renard", name: "Flair", job: "le renard", color: "#ff8a4c" },
  { id: "chat", name: "Sardine", job: "le chat", color: "#b79cff" },
  { id: "mouette", name: "Rafale", job: "la mouette", color: "#eef4f4" },
  { id: "crapaud", name: "Vase", job: "le crapaud", color: "#8fd05a" },
];

export const TOOLS = [
  { id: "aimant", name: "Aimant géant", icon: "🧲" },
  { id: "cerfvolant", name: "Cerf-volant", icon: "🪁" },
  { id: "parapluie", name: "Parapluie", icon: "☂️" },
  { id: "trompette", name: "Trompette", icon: "🎺" },
  { id: "skate", name: "Planche à roulettes", icon: "🛹" },
  { id: "savon", name: "Savon noir", icon: "🧼" },
];

// `dock`: the ferry calls there.
export const PLACES = [
  { id: "port", name: "Le Port", icon: "⚓", x: 135, y: 465, dock: true },
  { id: "moulin", name: "Le Moulin", icon: "🌾", x: 165, y: 185 },
  { id: "serre", name: "La Serre", icon: "🌵", x: 390, y: 85 },
  { id: "station", name: "La Station météo", icon: "🌡️", x: 635, y: 90 },
  { id: "cafe", name: "Le Café", icon: "☕", x: 860, y: 190, dock: true },
  { id: "grotte", name: "La Grotte", icon: "🦇", x: 870, y: 455, dock: true },
  { id: "foire", name: "La Fête foraine", icon: "🎡", x: 625, y: 545 },
  { id: "crique", name: "La Crique", icon: "🐚", x: 370, y: 550 },
];

export const LIGHTHOUSE = { id: "phare", x: 500, y: 318 };

const JUNCTIONS = {
  o: [285, 322], no: [385, 222], ne: [615, 222], e: [715, 322], se: [612, 420], so: [388, 420],
};

// [from, to, number of steps, how far the path bends sideways]
const PATHS = [
  ["phare", "no", 3, 8], ["phare", "ne", 3, -8], ["phare", "se", 3, 8], ["phare", "so", 3, -8],
  ["o", "no", 3, -14], ["no", "ne", 5, -26], ["ne", "e", 3, -14], ["e", "se", 3, -14], ["se", "so", 5, -26], ["so", "o", 3, -14],
  ["moulin", "o", 4, 16], ["moulin", "no", 5, -16], ["serre", "no", 3, 12], ["station", "ne", 3, -12],
  ["cafe", "ne", 5, 16], ["cafe", "e", 4, -16], ["grotte", "e", 4, 16], ["grotte", "se", 5, -16],
  ["foire", "se", 3, 12], ["crique", "so", 3, -12], ["port", "so", 5, 16], ["port", "o", 4, -16],
  ["port", "moulin", 6, -46], ["serre", "station", 5, -30], ["cafe", "grotte", 6, -46], ["foire", "crique", 5, -26],
];

function build() {
  const nodes = { phare: { ...LIGHTHOUSE } };
  for (const place of PLACES) nodes[place.id] = { id: place.id, x: place.x, y: place.y, place: true };
  for (const [id, [x, y]] of Object.entries(JUNCTIONS)) nodes[id] = { id, x, y };
  const next = {};
  const link = (a, b) => {
    (next[a] ??= []).push(b);
    (next[b] ??= []).push(a);
  };
  for (const [from, to, steps, bend] of PATHS) {
    const a = nodes[from];
    const b = nodes[to];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const cx = (a.x + b.x) / 2 - ((b.y - a.y) / length) * bend;
    const cy = (a.y + b.y) / 2 + ((b.x - a.x) / length) * bend;
    // Paths stop at the edge of a place, not in the middle of its drawing.
    const t0 = a.place ? 0.2 : 0;
    const t1 = b.place ? 0.8 : 1;
    let previous = from;
    for (let i = 1; i < steps; i++) {
      const t = t0 + ((t1 - t0) * i) / steps;
      const id = `${from}-${to}-${i}`;
      const point = (p, c, q) => Math.round((1 - t) ** 2 * p + 2 * t * (1 - t) * c + t ** 2 * q);
      nodes[id] = { id, x: point(a.x, cx, b.x), y: point(a.y, cy, b.y) };
      link(previous, id);
      previous = id;
    }
    link(previous, to);
  }
  return { nodes, next };
}

export const { nodes: NODES, next: NEIGHBOURS } = build();

export const PLACE_IDS = PLACES.map((place) => place.id);
export const isPlace = (id) => PLACE_IDS.includes(id);
export const placeOf = (id) => PLACES.find((place) => place.id === id) ?? null;

export const CARDS = [
  ...SUSPECTS.map((card) => ({ ...card, kind: "suspect" })),
  ...TOOLS.map((card) => ({ ...card, kind: "tool" })),
  ...PLACES.map(({ id, name, icon }) => ({ id, name, icon, kind: "place" })),
];
export const cardOf = (id) => CARDS.find((card) => card.id === id) ?? null;
export const characterOf = (id) => [...DETECTIVES, ...SUSPECTS].find((character) => character.id === id) ?? null;
export const KINDS = [["suspect", "Qui ?"], ["tool", "Avec quoi ?"], ["place", "Caché où ?"]];

// Shortest way from a node to a place, without the starting node. It may cross
// other places: the paths along the coast have no other way out.
export function wayTo(from, target) {
  const before = new Map([[from, null]]);
  const queue = [from];
  while (queue.length) {
    const id = queue.shift();
    if (id === target) {
      const way = [];
      for (let step = id; step !== from; step = before.get(step)) way.unshift(step);
      return way;
    }
    for (const neighbour of NEIGHBOURS[id]) {
      if (before.has(neighbour)) continue;
      before.set(neighbour, id);
      queue.push(neighbour);
    }
  }
  return [];
}

// Every place somebody can head for, nearest first.
export function destinations(from, steps) {
  return PLACE_IDS.filter((id) => id !== from)
    .map((id) => {
      const distance = wayTo(from, id).length;
      return { id, distance, reached: distance <= steps, left: Math.max(0, distance - steps) };
    })
    .sort((a, b) => a.distance - b.distance);
}
