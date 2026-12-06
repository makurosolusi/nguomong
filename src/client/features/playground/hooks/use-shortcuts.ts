import { useEffect, useRef } from "react";

export interface ShortcutActions {
  generate: () => void;
  togglePlay: () => void;
  stop: () => void;
}

const TYPING = new Set(["INPUT", "TEXTAREA", "SELECT", "BUTTON", "SUMMARY", "A"]);

/** Global keys: Ctrl/Cmd+Enter generate, Space play/pause (outside form controls), Esc stop. */
export function useShortcuts(actions: ShortcutActions): void {
  const ref = useRef(actions);
  ref.current = actions;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        ref.current.generate();
      } else if (e.key === "Escape") {
        ref.current.stop();
      } else if (e.key === " " && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const el = e.target instanceof HTMLElement ? e.target : null;
        if (el && (TYPING.has(el.tagName) || el.isContentEditable || el.getAttribute("role") === "slider")) return;
        e.preventDefault();
        ref.current.togglePlay();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
