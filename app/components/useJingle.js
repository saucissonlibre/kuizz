"use client";

import { useEffect, useState } from "react";
import { jingleReady, startJingle, stopJingle, unlockJingle } from "./jingle.js";

const STORAGE_KEY = "kuizz-jingle";

// Plays a waiting jingle whenever `playing` is true, unless it was switched off.
export function useJingle({ playing, question, deadline }) {
  const [enabled, setEnabled] = useState(true);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      setEnabled(localStorage.getItem(STORAGE_KEY) !== "off");
    } catch {}
    const unlock = () => unlockJingle().then(setReady).catch(() => {});
    if (navigator.userActivation?.hasBeenActive) unlock();
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  useEffect(() => {
    if (!playing || !enabled || !ready || !jingleReady()) return undefined;
    startJingle(deadline);
    return stopJingle;
  }, [playing, enabled, ready, question, deadline]);

  const toggle = () => {
    const next = !(enabled && ready);
    setEnabled(next);
    if (next) unlockJingle().then(setReady).catch(() => {});
    try {
      localStorage.setItem(STORAGE_KEY, next ? "on" : "off");
    } catch {}
  };

  return { on: enabled && ready, toggle };
}
