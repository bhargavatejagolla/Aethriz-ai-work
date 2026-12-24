import { useEffect, type RefObject } from "react";

/**
 * Pauses CSS animations inside the page's sections while they are off screen. Browsers keep running
 * them otherwise, which costs battery and main-thread time on long, animated pages.
 */
export function usePauseOffscreenAnimations(rootRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) entry.target.toggleAttribute("data-offscreen", !entry.isIntersecting);
      },
      { rootMargin: "200px 0px" }
    );
    root.querySelectorAll("section, footer").forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, [rootRef]);
}
