import { EyeOff } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import "./shell.strings";

interface Props {
  name: string;
  onStopImpersonating: () => void | Promise<void>;
}

/** Persistent strip shown while a developer impersonates a user. */
export function ImpersonationBanner({ name, onStopImpersonating }: Props) {
  const { t } = useTranslation("shell");
  const [busy, setBusy] = useState(false);
  const stop = async () => {
    setBusy(true);
    try {
      await onStopImpersonating();
    } finally {
      setBusy(false);
    }
  };
  return (
    <div role="status" className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 bg-warning px-4 py-2 text-sm font-medium text-warning-foreground">
      <span className="inline-flex items-center gap-2">
        <EyeOff className="size-4" aria-hidden="true" />
        {t("impersonation.banner", { name })}
      </span>
      <button type="button" disabled={busy} onClick={() => void stop()} className="rounded-lg bg-warning-foreground px-3 py-1 text-xs font-semibold text-warning transition-opacity hover:opacity-90 disabled:opacity-60">
        {t("impersonation.stop")}
      </button>
    </div>
  );
}
