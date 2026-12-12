import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import { getPlayerStore } from "./store/players.js";
import { getSessionStore, SESSION_TTL_MS } from "./store/sessions.js";

const derive = promisify(scrypt);

const SESSION_COOKIE = "kuizz_session";
const KEY_LEN = 32;
const SCRYPT = { N: 16384, r: 8, p: 1 };

export async function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = (await derive(String(password), salt, KEY_LEN, SCRYPT)).toString("hex");
  return { salt, hash };
}

export async function verifyPassword(password, credentials) {
  if (!credentials?.salt || !credentials?.hash) return false;
  const expected = Buffer.from(credentials.hash, "hex");
  const actual = await derive(String(password), credentials.salt, KEY_LEN, SCRYPT);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function passwordProblem(password) {
  const value = String(password ?? "");
  if (value.length < 4) return "password must be at least 4 characters";
  if (value.length > 100) return "password must be 100 characters or less";
  return null;
}

export async function signIn(name) {
  const token = randomBytes(32).toString("base64url");
  const sessions = await getSessionStore();
  await sessions.create(token, name);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
}

export async function signOut() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await (await getSessionStore()).destroy(token);
  jar.delete(SESSION_COOKIE);
}

export async function currentName() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return (await getSessionStore()).nameFor(token);
}

export async function currentPlayer() {
  const name = await currentName();
  if (!name) return null;
  return (await getPlayerStore()).get(name);
}
