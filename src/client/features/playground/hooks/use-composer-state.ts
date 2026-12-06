import { useEffect, useState } from "react";
import { loadSettings, saveSettings, type Settings } from "../lib/settings";

const TEXT_KEY = "nguomong.text";

/** Text and fine-tune settings, restored from localStorage so a reload never loses work. */
export function useComposerState() {
  const [settings, setSettings] = useState<Settings>(() => loadSettings(localStorage));
  const [text, setText] = useState(() => localStorage.getItem(TEXT_KEY) ?? "");
  useEffect(() => saveSettings(localStorage, settings), [settings]);
  useEffect(() => localStorage.setItem(TEXT_KEY, text), [text]);
  return { settings, setSettings, text, setText };
}
