import clsx from "clsx";
import { Check, Copy } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import type { Settings } from "../lib/settings";
import { generateSnippet, type SnippetKind } from "../lib/snippets";

const KINDS: SnippetKind[] = ["curl", "python", "javascript"];
const COPIED_FLASH_MS = 1600;

interface Props {
  text: string;
  settings: Settings;
  authRequired: boolean;
}

/** curl / OpenAI Python / OpenAI JS snippets that follow the composer and fine-tune settings. */
export function CodePanel({ text, settings, authRequired }: Props) {
  const { t } = useTranslation();
  const [kind, setKind] = useState<SnippetKind>("curl");
  const [copied, setCopied] = useState(false);
  const code = useMemo(
    () => generateSnippet(kind, { baseUrl: window.location.origin, text: text || t("composer.placeholder"), settings, authRequired }),
    [kind, text, settings, authRequired, t],
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      toast.success(t("toast.copied"));
      setTimeout(() => setCopied(false), COPIED_FLASH_MS);
    } catch {
      toast.error(t("toast.copyFailed"));
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <div role="tablist" aria-label={t("code.title")} className="flex gap-1 rounded-xl border border-border bg-secondary/70 p-0.5">
          {KINDS.map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              id={`snippet-tab-${k}`}
              aria-selected={kind === k}
              aria-controls="snippet-panel"
              tabIndex={kind === k ? 0 : -1}
              onClick={() => setKind(k)}
              onKeyDown={(e) => {
                const dir = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
                if (!dir) return;
                const next = KINDS[(KINDS.indexOf(k) + dir + KINDS.length) % KINDS.length]!;
                setKind(next);
                document.getElementById(`snippet-tab-${next}`)?.focus();
              }}
              className={clsx(
                "rounded-[0.65rem] px-3 py-1.5 text-xs font-medium transition-colors duration-150",
                kind === k ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t(`code.tabs.${k}`)}
            </button>
          ))}
        </div>
        <span className="flex-1" />
        <button type="button" className="btn" onClick={copy}>
          {copied ? <Check className="size-4 text-chart-2" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
          {copied ? t("code.copied") : t("code.copy")}
        </button>
      </div>
      <pre
        id="snippet-panel"
        role="tabpanel"
        aria-labelledby={`snippet-tab-${kind}`}
        tabIndex={0}
        className="max-h-96 overflow-auto rounded-xl border border-border bg-background/70 p-4 font-mono text-[0.8rem] leading-6 text-foreground"
      >
        <code>{code}</code>
      </pre>
      <p className="text-xs text-muted-foreground">{t("code.note")}</p>
    </div>
  );
}
