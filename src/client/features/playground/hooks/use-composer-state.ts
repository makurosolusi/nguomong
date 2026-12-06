import { useEffect, useRef, useState } from "react";
import { hasSavedSettings, loadSettings, saveSettings, type Settings } from "../lib/settings";

export const TEXT_KEY = "nguomong.text";

/**
 * Text and fine-tune settings, restored from localStorage so a reload never loses work.
 * A first visit (nothing saved) adopts the server's defaults once they arrive.
 */
export function useComposerState(serverDefaults: Settings | null) {
  const firstVisit = useRef(!hasSavedSettings(localStorage));
  const [settings, setSettings] = useState<Settings>(() => loadSettings(localStorage));
  const [text, setText] = useState(() => localStorage.getItem(TEXT_KEY) ?? "");
  useEffect(() => {
    if (!serverDefaults || !firstVisit.current) return;
    firstVisit.current = false;
    setSettings(serverDefaults);
  }, [serverDefaults]);
  useEffect(() => saveSettings(localStorage, settings), [settings]);
  useEffect(() => localStorage.setItem(TEXT_KEY, text), [text]);
  return { settings, setSettings, text, setText };
}
