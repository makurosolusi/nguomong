import { Check, Copy } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "../../../components/ui";
import { useCopy } from "../hooks/use-copy";

interface Props {
  value: string;
  /** Short noun for the screen-reader label ("redirect URI" -> "Copy redirect URI"). */
  what: string;
  className?: string;
}

/** A read-only value in a code block with a copy button that confirms in place and for screen readers. */
export function CopyField({ value, what, className }: Props) {
  const { t } = useTranslation("setup");
  const { copied, copy } = useCopy();
  return (
    <div className={cn("flex items-stretch gap-1 rounded-xl border border-border bg-secondary/70 pl-3", className)}>
      <code className="min-w-0 flex-1 self-center py-2 font-mono text-xs break-all text-foreground select-all">{value}</code>
      <button
        type="button"
        onClick={() => void copy(value)}
        aria-label={t("common.copyLabel", { what })}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-r-xl px-3 text-xs font-medium text-muted-foreground transition-colors duration-150 hover:bg-card hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
      >
        {copied ? <Check className="size-4 text-chart-2" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
        <span aria-hidden="true">{copied ? t("common.copied") : t("common.copy")}</span>
      </button>
      <span className="sr-only" role="status">
        {copied ? t("common.copied") : ""}
      </span>
    </div>
  );
}
