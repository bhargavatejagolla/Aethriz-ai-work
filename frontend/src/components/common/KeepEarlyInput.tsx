"use client";

import { useEffect } from "react";

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

function setValueUnseen(field: Field, value: string) {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value")?.set?.call(field, value);
}

/**
 * Keeps what people (or browser autofill) enter before React has started, which matters on slow phones.
 * React does not replay those changes: a controlled field keeps its empty state and wipes the text on the
 * next update. This reports each early value to React once, as a normal change event.
 */
export default function KeepEarlyInput() {
  useEffect(() => {
    document.querySelectorAll<Field>("input, textarea, select").forEach((field) => {
      if (field instanceof HTMLInputElement && field.type === "file") return;

      if (field instanceof HTMLInputElement && (field.type === "checkbox" || field.type === "radio")) {
        if (field.checked === field.defaultChecked) return;
        field.checked = field.defaultChecked;
        field.click();
        return;
      }

      const initial =
        field instanceof HTMLSelectElement
          ? ([...field.options].find((option) => option.defaultSelected) ?? field.options[0])?.value ?? ""
          : field.defaultValue;
      const typed = field.value;
      if (typed === initial) return;
      // React ignores events whose value it has already seen, so step back through its own setter first.
      field.value = initial;
      setValueUnseen(field, typed);
      field.dispatchEvent(new Event(field instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
    });
  }, []);

  return null;
}
