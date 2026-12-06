import { FileKey2, KeyRound, Loader2, Lock, Terminal, TerminalSquare } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button, FormField, Input } from "../../../components/ui";
import { errorKind, exchangeToken, type SetupErrorKind } from "../lib/api";
import { groupToken, isCompleteToken, normalizeToken } from "../lib/token";
import { CopyField } from "./copy-field";
import { StepHeader } from "./step-frame";

interface Props {
  /** Absolute path of setup-token.txt, or null. */
  tokenFile: string | null;
  /** The magic link is being exchanged right now. */
  checkingLink: boolean;
  /** Outcome of a failed magic-link exchange, shown like a failed paste. */
  linkError: SetupErrorKind | null;
  onUnlocked: () => void;
}

type UnlockError = SetupErrorKind | "tooShort";

const ERROR_KEY: Record<UnlockError, string> = {
  tooShort: "unlock.tooShort",
  invalid: "unlock.invalid",
  rateLimited: "unlock.rateLimited",
  network: "unlock.network",
  alreadyClaimed: "unlock.unknown", // the root screen switches to "already claimed" on its own after a refetch
  unknown: "unlock.unknown",
};

function Location({ icon, title, body, children }: { icon: ReactNode; title: string; body: string; children: ReactNode }) {
  return (
    <li className="rise rounded-xl border border-border bg-secondary/40 p-4">
      <div className="flex items-center gap-2.5">
        <span className="grid size-8 place-items-center rounded-lg bg-primary/12 text-primary" aria-hidden="true">
          {icon}
        </span>
        <h3 className="text-sm font-semibold">{title}</h3>
      </div>
      <p className="mt-2 mb-3 text-sm text-muted-foreground">{body}</p>
      <div className="grid gap-2">{children}</div>
    </li>
  );
}

/** Token mode, before the claim cookie: where to find the token (three places) and a paste-friendly input. */
export function UnlockScreen({ tokenFile, checkingLink, linkError, onUnlocked }: Props) {
  const { t } = useTranslation("setup");
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<UnlockError | null>(null);
  const shownError = error ?? linkError;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!isCompleteToken(value)) return setError("tooShort");
    setBusy(true);
    setError(null);
    try {
      await exchangeToken(normalizeToken(value));
      onUnlocked();
    } catch (err) {
      setError(errorKind(err));
      setBusy(false);
    }
  };

  return (
    <div>
      <StepHeader icon={<Lock className="size-5" />} title={t("unlock.title")} body={t("unlock.body")} />

      {checkingLink && (
        <p role="status" className="mb-5 flex items-center gap-2 rounded-xl border border-primary/40 bg-primary/10 px-3 py-2 text-sm text-primary">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          {t("unlock.magic")}
        </p>
      )}

      <ol className="grid gap-3">
        <Location icon={<Terminal className="size-4" />} title={t("unlock.terminal")} body={t("unlock.terminalBody")}>
          <CopyField value={t("unlock.terminalLine")} what={t("unlock.terminal")} />
        </Location>
        <Location icon={<FileKey2 className="size-4" />} title={t("unlock.file")} body={t("unlock.fileBody")}>
          {tokenFile ? <CopyField value={tokenFile} what={t("unlock.file")} /> : <p className="text-xs text-muted-foreground">{t("unlock.fileMissing")}</p>}
        </Location>
        <Location icon={<TerminalSquare className="size-4" />} title={t("unlock.command")} body={t("unlock.commandBody")}>
          <CopyField value={t("unlock.cmdBinary")} what={t("unlock.command")} />
          <CopyField value={t("unlock.cmdDev")} what={t("unlock.command")} />
        </Location>
      </ol>

      <form onSubmit={(e) => void submit(e)} className="mt-6 grid gap-4 border-t border-border pt-6" noValidate>
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <KeyRound className="size-4 text-primary" aria-hidden="true" />
          {t("unlock.pasteTitle")}
        </h3>
        <FormField label={t("unlock.tokenLabel")} description={t("unlock.tokenHint")} error={shownError ? t(ERROR_KEY[shownError]) : undefined} required>
          {(w) => (
            <Input
              {...w}
              value={value}
              onChange={(e) => {
                setValue(groupToken(e.target.value));
                setError(null);
              }}
              placeholder={t("unlock.tokenPlaceholder")}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              className="h-12 font-mono tracking-wider"
            />
          )}
        </FormField>
        <Button type="submit" variant="gradient" size="lg" loading={busy} disabled={!value}>
          {busy ? t("unlock.checking") : t("unlock.submit")}
        </Button>
      </form>
    </div>
  );
}
