import { useEffect, useState } from "react";

const INTERACTIONS = ["pointerdown", "touchstart", "scroll", "keydown"] as const;

/**
 * Says when to start a heavy, non-essential visual that has a still image in its place.
 * Touch devices: at the first interaction, so a quick visit costs no extra data or battery.
 * Others: once the page has loaded and the browser is idle.
 */
export function useStartHeavyVisual(): boolean {
  const [started, setStarted] = useState(false);

  useEffect(() => {
    const start = () => setStarted(true);

    if (window.matchMedia("(pointer: coarse)").matches) {
      INTERACTIONS.forEach((type) => window.addEventListener(type, start, { once: true, passive: true }));
      return () => INTERACTIONS.forEach((type) => window.removeEventListener(type, start));
    }

    // Safari has no requestIdleCallback.
    const canIdle = typeof window.requestIdleCallback === "function";
    let handle = 0;
    const schedule = () => {
      handle = canIdle ? window.requestIdleCallback(start, { timeout: 2500 }) : window.setTimeout(start, 300);
    };
    if (document.readyState === "complete") schedule();
    else window.addEventListener("load", schedule, { once: true });
    return () => {
      window.removeEventListener("load", schedule);
      if (canIdle) window.cancelIdleCallback(handle);
      else window.clearTimeout(handle);
    };
  }, []);

  return started;
}
