"use client";

import { useEffect, useRef, useState } from "react";

export function useEvents({ username, code, onEvent }) {
  const cb = useRef(onEvent);
  cb.current = onEvent;
  useEffect(() => {
    if (!username && !code) return;
    const params = new URLSearchParams();
    if (username) params.set("username", username);
    if (code) params.set("code", code);
    const es = new EventSource(`/api/events?${params}`);
    es.onmessage = (m) => {
      try {
        cb.current?.(JSON.parse(m.data));
      } catch {
        /* ignore */
      }
    };
    return () => es.close();
  }, [username, code]);
}

export function useRoomState(code, username) {
  const [state, setState] = useState(null);
  useEffect(() => {
    if (!code) return;
    let alive = true;
    fetch(`/api/state?code=${encodeURIComponent(code)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (alive && d) setState(d.state);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [code]);
  useEvents({
    username,
    code,
    onEvent: (ev) => {
      if (ev.type === "state") setState(ev.state);
    },
  });
  return state;
}
