"use client";

import { useEffect, useRef, useState } from "react";

const LABELS = {
  idle: "▶ Play the clip",
  playing: "⏸ Pause",
  error: "↻ Retry",
};

export default function AudioVisual({ visual, autoplay = false, silent = false, stop = false }) {
  const audio = useRef(null);
  const [status, setStatus] = useState("idle");

  useEffect(() => {
    const el = audio.current;
    if (!el) return;
    const playing = () => setStatus("playing");
    const stopped = () => setStatus("idle");
    const failed = () => setStatus("error");
    el.addEventListener("play", playing);
    el.addEventListener("pause", stopped);
    el.addEventListener("ended", stopped);
    el.addEventListener("error", failed);
    return () => {
      el.removeEventListener("play", playing);
      el.removeEventListener("pause", stopped);
      el.removeEventListener("ended", stopped);
      el.removeEventListener("error", failed);
    };
  }, []);

  useEffect(() => {
    setStatus("idle");
    const el = audio.current;
    if (!el || !autoplay) return;
    el.currentTime = 0;
    el.play().catch(() => setStatus("idle"));
  }, [visual, autoplay]);

  useEffect(() => {
    if (stop) audio.current?.pause();
  }, [stop]);

  if (silent) return <div className="audio-hint">🔊 Listen to the clip on the TV screen</div>;

  const toggle = () => {
    const el = audio.current;
    if (!el) return;
    if (status === "playing") {
      el.pause();
      return;
    }
    el.currentTime = 0;
    el.play().catch(() => setStatus("error"));
  };

  return (
    <div className="audio">
      <audio ref={audio} src={`/api/clip/${visual}`} preload="auto" />
      <button className="audio-btn" onClick={toggle} aria-label="blindtest clip">
        {LABELS[status]}
      </button>
    </div>
  );
}
