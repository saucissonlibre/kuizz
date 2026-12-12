"use client";

import { useEffect, useState } from "react";

export default function TimerBar({ deadline, total, paused }) {
  const [left, setLeft] = useState(() => Math.max(0, deadline - Date.now()));
  useEffect(() => {
    if (paused) return;
    const t = setInterval(() => setLeft(Math.max(0, deadline - Date.now())), 100);
    return () => clearInterval(t);
  }, [deadline, paused]);
  const pct = paused ? 100 : total > 0 ? (left / total) * 100 : 0;
  return (
    <div className="timer">
      <div style={{ width: `${pct}%` }} />
    </div>
  );
}
