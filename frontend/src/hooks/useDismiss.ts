import { useEffect, useRef, type RefObject } from "react";

/**
 * Closes a menu or dropdown on Escape or on a press outside `containerRef`.
 * Escape also returns focus to the container's `aria-expanded` toggle.
 */
export function useDismiss(open: boolean, close: () => void, containerRef: RefObject<HTMLElement | null>) {
  const closeRef = useRef(close);

  useEffect(() => {
    closeRef.current = close;
  }, [close]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) closeRef.current();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      containerRef.current?.querySelector<HTMLElement>('[aria-expanded="true"]')?.focus();
      closeRef.current();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, containerRef]);
}
