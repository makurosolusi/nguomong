import { KeyRound } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

interface Props {
  apiKey: string | null;
  onChange: (key: string | null) => void;
  /** Bump to pull focus into the field (after a 401). */
  focusSignal: number;
}

/** Only mounted when /api/meta says auth is required. The key lives in sessionStorage. */
export function ApiKeyBar({ apiKey, onChange, focusSignal }: Props) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const showField = !apiKey || editing;

  const [seenSignal, setSeenSignal] = useState(focusSignal);
  if (seenSignal !== focusSignal) {
    setSeenSignal(focusSignal);
    setEditing(true);
    queueMicrotask(() => input.current?.focus());
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const v = draft.trim();
    if (!v) return;
    onChange(v);
    setDraft("");
    setEditing(false);
  };

  return (
    <form onSubmit={submit} className="card rise flex flex-wrap items-center gap-3 px-4 py-3" aria-label={t("auth.label")}>
      <KeyRound className="size-4 text-primary" aria-hidden="true" />
      {showField ? (
        <>
          <label htmlFor="api-key" className="sr-only">
            {t("auth.label")}
          </label>
          <input
            id="api-key"
            ref={input}
            type="password"
            autoComplete="off"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={t("auth.placeholder")}
            className="input min-w-0 flex-1 basis-56"
          />
          <button type="submit" className="btn" disabled={!draft.trim()}>
            {t("auth.save")}
          </button>
          <p className="basis-full text-xs text-muted-foreground">{apiKey ? t("auth.hint") : t("auth.needed")}</p>
        </>
      ) : (
        <>
          <span className="text-sm">{t("auth.saved")}</span>
          <span className="flex-1" />
          <button type="button" className="btn" onClick={() => setEditing(true)}>
            {t("auth.change")}
          </button>
        </>
      )}
    </form>
  );
}
