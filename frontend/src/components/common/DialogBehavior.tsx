"use client";

import { useEffect, useRef } from "react";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

/** Open dialogs, topmost last. Only the topmost one reacts to the keyboard. */
const openDialogs: HTMLElement[] = [];
let unlockScroll: (() => void) | null = null;

/** Safari does not focus a button when it is tapped, so remember the last pressed control as the opener. */
let lastPressed: HTMLElement | null = null;
if (typeof document !== "undefined") {
  document.addEventListener(
    "pointerdown",
    (event) => {
      lastPressed = event.target instanceof Element ? event.target.closest<HTMLElement>(FOCUSABLE) : null;
    },
    { capture: true, passive: true }
  );
}

function lockScroll() {
  const { documentElement: root, body } = document;
  const previous = { overflow: root.style.overflow, padding: body.style.paddingRight };
  const scrollbar = window.innerWidth - root.clientWidth;
  root.style.overflow = "hidden";
  if (scrollbar > 0) body.style.paddingRight = `${scrollbar}px`;
  return () => {
    root.style.overflow = previous.overflow;
    body.style.paddingRight = previous.padding;
  };
}

/**
 * Render as a direct child of a `role="dialog"` element to give it modal behaviour:
 * focus moves in and stays in, Escape closes, the page behind stops scrolling,
 * and focus returns to the control that opened it.
 */
export default function DialogBehavior({ onClose }: { onClose?: () => void }) {
  const markerRef = useRef<HTMLSpanElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const dialog = markerRef.current?.parentElement;
    if (!dialog) return;

    const focused = document.activeElement as HTMLElement | null;
    const opener = focused && focused !== document.body ? focused : lastPressed;
    if (!dialog.hasAttribute("tabindex")) dialog.tabIndex = -1;
    if (openDialogs.length === 0) unlockScroll = lockScroll();
    openDialogs.push(dialog);
    // Focus the dialog, not its first field, so a phone keyboard does not cover it on open.
    if (!dialog.contains(opener)) dialog.focus({ preventScroll: true });

    const onKeyDown = (event: KeyboardEvent) => {
      if (openDialogs[openDialogs.length - 1] !== dialog) return;
      if (event.key === "Escape" && onCloseRef.current) {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const items = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (item) => item.getClientRects().length > 0
      );
      if (items.length === 0) {
        event.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (!dialog.contains(active) || (event.shiftKey && (active === first || active === dialog))) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      openDialogs.splice(openDialogs.indexOf(dialog), 1);
      if (openDialogs.length === 0) {
        unlockScroll?.();
        unlockScroll = null;
      }
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  return <span ref={markerRef} hidden />;
}
