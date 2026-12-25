"use client";

import { useEffect, useRef, useState } from "react";
import { getTimeLeft, shouldVibrate } from "./timer-utils.js";

export default function TimerBar({ deadline, total, paused, remaining, vibrate = false, questionId = null }) {
  const computeLeft = () => getTimeLeft(deadline, paused, remaining);
  const [left, setLeft] = useState(computeLeft);
  const warnedQuestion = useRef(null);

  useEffect(() => {
    setLeft(computeLeft());
    if (paused) return;
    const t = setInterval(() => setLeft(Math.max(0, deadline - Date.now())), 100);
    return () => clearInterval(t);
  }, [deadline, paused, remaining]);

  useEffect(() => {
    if (typeof navigator.vibrate !== "function" || !shouldVibrate({
      enabled: vibrate,
      paused,
      deadline,
      remaining,
      questionId,
      warnedQuestionId: warnedQuestion.current,
    })) return;
    warnedQuestion.current = questionId;
    navigator.vibrate([200, 100, 200]);
  }, [deadline, left, paused, questionId, remaining, vibrate]);

  const pct = total > 0 ? Math.min(100, Math.max(0, (left / total) * 100)) : 0;
  const seconds = Math.ceil(left / 1000);
  return (
    <div className={`timer-row ${paused ? "paused" : ""}`}>
      <div
        className="timer"
        role="timer"
        aria-label={paused ? `Pause, ${seconds} secondes restantes` : `${seconds} secondes restantes`}
      >
        <div style={{ width: `${pct}%` }} />
      </div>
      <span className="timer-seconds" aria-hidden="true">{seconds} s</span>
    </div>
  );
}
