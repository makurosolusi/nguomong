import { Check, Copy, ShieldAlert } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Button, DialogDescription, DialogTitle, Tabs, TabsContent, TabsList, TabsTrigger } from "../../../components/ui";
import { SNIPPET_KINDS, snippetWithKey } from "../lib/key-snippets";

const COPIED_FLASH_MS = 1800;

/** Writes to the clipboard; resolves false (never throws) when the browser refuses. */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function CopyButton({ text, label, doneLabel, onCopied, variant = "secondary" }: { text: string; label: string; doneLabel: string; onCopied?: () => void; variant?: "secondary" | "gradient" }) {
  const { t } = useTranslation("app");
  const [done, setDone] = useState(false);
  const click = async () => {
    if (!(await copyText(text))) return void toast.error(t("reveal.copyFailed"));
    setDone(true);
    onCopied?.();
    setTimeout(() => setDone(false), COPIED_FLASH_MS);
  };
  return (
    <Button variant={variant} size="sm" onClick={click}>
      {done ? <Check className="size-4 text-ok" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
      <span aria-live="polite">{done ? doneLabel : label}</span>
    </Button>
  );
}

interface Props {
  name: string;
  secret: string;
  onCopied: () => void;
  onDone: () => void;
}

/** The one-time screen: the full key, a warning, and snippets that already contain it. */
export function KeyReveal({ name, secret, onCopied, onDone }: Props) {
  const { t } = useTranslation("app");
  const snippets = useMemo(() => SNIPPET_KINDS.map((k) => [k, snippetWithKey(k, window.location.origin, secret)] as const), [secret]);

  return (
    <div className="grid gap-4">
      <div className="grid gap-1">
        <DialogTitle>{t("reveal.title")}</DialogTitle>
        <DialogDescription>{t("reveal.description")}</DialogDescription>
      </div>
      <div role="note" className="flex gap-3 rounded-xl border border-[color:var(--danger-edge)] bg-[color:var(--danger-soft)] p-3 text-sm">
        <ShieldAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden="true" />
        <p>{t("reveal.warning")}</p>
      </div>
      <div className="grid gap-2">
        <label htmlFor="new-key-value" className="field-label">{t("reveal.keyLabel", { name })}</label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id="new-key-value"
            readOnly
            value={secret}
            spellCheck={false}
            autoComplete="off"
            onFocus={(e) => e.currentTarget.select()}
            className="input min-w-0 flex-1 font-mono text-[0.8rem]"
          />
          <CopyButton
            variant="gradient"
            text={secret}
            label={t("reveal.copy")}
            doneLabel={t("reveal.copied")}
            onCopied={() => {
              onCopied();
              toast.success(t("reveal.toastCopied"));
            }}
          />
        </div>
      </div>
      <Tabs defaultValue={SNIPPET_KINDS[0]}>
        <div className="flex items-center justify-between gap-3">
          <span className="field-label">{t("reveal.snippets")}</span>
          <TabsList aria-label={t("reveal.snippets")}>
            {SNIPPET_KINDS.map((k) => <TabsTrigger key={k} value={k}>{t(`reveal.snippetTabs.${k}`)}</TabsTrigger>)}
          </TabsList>
        </div>
        {snippets.map(([k, code]) => (
          <TabsContent key={k} value={k} className="grid gap-2">
            <pre tabIndex={0} className="max-h-60 overflow-auto rounded-xl border border-line bg-bg/70 p-4 font-mono text-[0.78rem] leading-6"><code>{code}</code></pre>
            <div><CopyButton text={code} label={t("reveal.copySnippet")} doneLabel={t("reveal.copied")} /></div>
          </TabsContent>
        ))}
      </Tabs>
      <div className="flex justify-end">
        <Button variant="secondary" onClick={onDone}>{t("reveal.done")}</Button>
      </div>
    </div>
  );
}
