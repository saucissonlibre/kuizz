import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import topojson from "topojson-client";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUTPUT = path.join(root, "lib/questions/countries.js");
const SOURCE = process.env.KUIZZ_MAP_SOURCE ?? "countries-50m.json";
const TOLERANCE = Number(process.env.KUIZZ_MAP_TOLERANCE ?? 0.25);
const MIN_AREA_RATIO = 0.02;
const NEARBY_PADDING = 0.35;

const ALIASES = {
  usa: "United States of America",
  uk: "United Kingdom",
  "south-korea": "South Korea",
  "north-korea": "North Korea",
  russia: "Russia",
  czechia: "Czechia",
  "ivory-coast": "Côte d'Ivoire",
  "dominican-republic": "Dominican Republic",
};

function slug(text) {
  return String(text)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function outerRings(geometry) {
  if (geometry.type === "Polygon") return [geometry.coordinates[0]];
  if (geometry.type === "MultiPolygon") return geometry.coordinates.map((polygon) => polygon[0]);
  return [];
}

function ringArea(ring) {
  let total = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    total += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  }
  return Math.abs(total / 2);
}

function ringBounds(ring) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of ring) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return { minX, minY, maxX, maxY };
}

function keepNearbyRings(rings) {
  const sorted = rings.filter((ring) => ring.area > 0).sort((a, b) => b.area - a.area);
  const anchor = sorted[0];
  if (!anchor) return [];
  const box = ringBounds(anchor.coordinates);
  const padX = (box.maxX - box.minX) * NEARBY_PADDING;
  const padY = (box.maxY - box.minY) * NEARBY_PADDING;
  return sorted.filter((ring) => {
    if (ring.area < anchor.area * MIN_AREA_RATIO) return false;
    const b = ringBounds(ring.coordinates);
    const cx = (b.minX + b.maxX) / 2;
    const cy = (b.minY + b.maxY) / 2;
    return cx >= box.minX - padX && cx <= box.maxX + padX && cy >= box.minY - padY && cy <= box.maxY + padY;
  });
}

function project(rings) {
  let latSum = 0;
  let latCount = 0;
  for (const ring of rings) {
    for (const [, lat] of ring.coordinates) {
      latSum += lat;
      latCount += 1;
    }
  }
  const squeeze = Math.cos(((latSum / latCount) * Math.PI) / 180);
  const flat = rings.map((ring) => ({
    coordinates: ring.coordinates.map(([lon, lat]) => [lon * squeeze, -lat]),
  }));

  const { minX, minY, maxX, maxY } = ringBounds(flat.flatMap((ring) => ring.coordinates));
  const width = maxX - minX;
  const height = maxY - minY;
  const scale = 100 / Math.max(width, height);
  const offsetX = (100 - width * scale) / 2;
  const offsetY = (100 - height * scale) / 2;
  return flat.map((ring) => ({
    coordinates: ring.coordinates.map(([x, y]) => [
      (x - minX) * scale + offsetX,
      (y - minY) * scale + offsetY,
    ]),
  }));
}

function pointLineDistance([px, py], [ax, ay], [bx, by]) {
  const dx = bx - ax;
  const dy = by - ay;
  const length = Math.hypot(dx, dy);
  if (length === 0) return Math.hypot(px - ax, py - ay);
  return Math.abs(dy * px - dx * py + bx * ay - by * ax) / length;
}

function douglasPeucker(points, tolerance) {
  if (points.length <= 2) return points;
  let index = -1;
  let distance = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const d = pointLineDistance(points[i], points[0], points[points.length - 1]);
    if (d > distance) {
      distance = d;
      index = i;
    }
  }
  if (distance <= tolerance || index === -1) return [points[0], points[points.length - 1]];
  const left = douglasPeucker(points.slice(0, index + 1), tolerance);
  const right = douglasPeucker(points.slice(index), tolerance);
  return [...left.slice(0, -1), ...right];
}

function simplifyRing(points, tolerance) {
  const open = points.slice(0, -1);
  if (open.length <= 3) return open;
  const [startX, startY] = open[0];
  let far = 0;
  let farDistance = -1;
  for (let i = 1; i < open.length; i++) {
    const d = (open[i][0] - startX) ** 2 + (open[i][1] - startY) ** 2;
    if (d > farDistance) {
      farDistance = d;
      far = i;
    }
  }
  const head = douglasPeucker(open.slice(0, far + 1), tolerance);
  const tail = douglasPeucker([...open.slice(far), open[0]], tolerance);
  return [...head.slice(0, -1), ...tail.slice(0, -1)];
}

function fmt(value) {
  const rounded = Math.round(value * 10) / 10;
  return (Object.is(rounded, -0) ? 0 : rounded).toString();
}

function toPath(rings) {
  const parts = [];
  for (const ring of rings) {
    const points = simplifyRing(ring.coordinates, TOLERANCE);
    if (points.length < 3) continue;
    const [startX, startY] = points[0];
    const segments = points.slice(1).map(([x, y]) => `L${fmt(x)} ${fmt(y)}`);
    parts.push(`M${fmt(startX)} ${fmt(startY)}${segments.join("")}Z`);
  }
  return parts.join("");
}

const require = createRequire(import.meta.url);
const localFile = path.join(root, "node_modules/world-atlas", SOURCE);
const dataFile = existsSync(localFile) ? localFile : require.resolve(`world-atlas/${SOURCE}`);
const topo = JSON.parse(readFileSync(dataFile, "utf8"));
const features = topojson.feature(topo, topo.objects.countries).features;

const byName = new Map();
for (const item of features) {
  const name = item.properties?.name;
  if (name) byName.set(slug(name), item);
}

const bank = JSON.parse(readFileSync(path.join(root, "questions/bank.json"), "utf8"));
const wanted = [...new Set(bank.questions.filter((q) => q.type === "map").map((q) => q.visual))].sort();
if (!wanted.length) throw new Error("bank.json has no map questions, nothing to generate");

const outputs = {};
const missing = [];
for (const key of wanted) {
  const item = byName.get(slug(ALIASES[key] ?? key));
  if (!item) {
    missing.push(key);
    continue;
  }
  const rings = keepNearbyRings(
    outerRings(item.geometry).map((coordinates) => ({ coordinates, area: ringArea(coordinates) }))
  );
  outputs[key] = toPath(project(rings));
}

if (missing.length) {
  throw new Error(
    `no shape for: ${missing.join(", ")}\nknown names: ${[...byName.keys()].sort().join(", ")}`
  );
}

const lines = Object.keys(outputs)
  .sort()
  .map((key) => `  ${JSON.stringify(key)}: ${JSON.stringify(outputs[key])},`);
writeFileSync(OUTPUT, `export const COUNTRY_PATHS = {\n${lines.join("\n")}\n};\n`);

const sizes = Object.entries(outputs).map(([key, d]) => `${key} ${(d.length / 1024).toFixed(1)}kB`);
console.log(
  `wrote ${path.relative(root, OUTPUT)} from ${SOURCE} (tolerance ${TOLERANCE}) — ${wanted.length} silhouettes: ${sizes.join(", ")}`
);
