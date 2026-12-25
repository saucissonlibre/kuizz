"use client";

import { useEffect, useRef } from "react";

export default function VideoVisual({ visual, autoplay = false, paused = false }) {
  const video = useRef(null);

  useEffect(() => {
    const el = video.current;
    if (!el || !autoplay) return;
    // Browsers only start a video on their own when it is muted, and React does
    // not reliably write the attribute.
    el.muted = true;
    if (paused) el.pause();
    else el.play().catch(() => {});
  }, [visual, autoplay, paused]);

  return (
    <video
      ref={video}
      className="question-image question-video"
      src={visual}
      muted
      loop
      playsInline
      controls={!autoplay}
      preload={autoplay ? "auto" : "none"}
      aria-label="Vidéo à identifier"
    />
  );
}
