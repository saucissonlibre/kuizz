"use client";

import { useEffect, useState } from "react";

export default function TimerBar({ deadline, total }) {
  const [left, setLeft] = useState(() => Math.max(0, deadline - Date.now()));
  useEffect(() => {
    const t = setInterval(() => setLeft(Math.max(0, deadline - Date.now())), 100);
    return () => clearInterval(t);
  }, [deadline]);
  const pct = total > 0 ? (left / total) * 100 : 0;
  return (
    <div className="timer">
      <div style={{ width: `${pct}%` }} />
    </div>
  );
}
