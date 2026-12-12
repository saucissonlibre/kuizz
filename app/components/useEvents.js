"use client";

import { useEffect, useRef, useState } from "react";

export function useEvents({ code, onEvent, enabled = true }) {
  const cb = useRef(onEvent);
  cb.current = onEvent;
  useEffect(() => {
    if (!enabled) return;
    const params = new URLSearchParams();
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
  }, [code, enabled]);
}

export function useRoomState(code) {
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
    code,
    enabled: Boolean(code),
    onEvent: (ev) => {
      if (ev.type === "state") setState(ev.state);
    },
  });
  return state;
}
