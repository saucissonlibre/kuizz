import { randomInt } from "node:crypto";

const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function makeCode(prefix, exists) {
  let code;
  do {
    code = `${prefix}-${Array.from({ length: 4 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join("")}`;
  } while (exists(code));
  return code;
}

export function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function clamp(n, min, max, fallback) {
  const v = Number(n);
  if (!Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(v)));
}

export function cleanName(name) {
  return String(name ?? "").trim().slice(0, 20);
}
