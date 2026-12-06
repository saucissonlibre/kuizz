import { NextResponse } from "next/server";

export async function jsonBody(req) {
  try {
    return await req.json();
  } catch {
    return {};
  }
}

export const ok = (data, status = 200) => NextResponse.json(data, { status });
export const err = (message, status = 400) => NextResponse.json({ error: message }, { status });
