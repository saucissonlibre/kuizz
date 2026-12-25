"use client";

import { useEffect } from "react";

export default function useWakeLock(active) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let disposed = false;
    let requesting = false;
    let sentinel = null;

    const release = () => {
      const current = sentinel;
      sentinel = null;
      current?.release().catch(() => {});
    };

    const acquire = async () => {
      if (disposed || requesting || sentinel || document.hidden) return;
      requesting = true;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (disposed || document.hidden) {
          await next.release().catch(() => {});
          return;
        }
        sentinel = next;
        next.addEventListener("release", () => {
          if (sentinel === next) sentinel = null;
        }, { once: true });
      } catch {} finally {
        requesting = false;
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) release();
      else acquire();
    };

    acquire();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", onVisibilityChange);
      release();
    };
  }, [active]);
}
