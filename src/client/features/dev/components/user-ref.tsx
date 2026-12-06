import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { cn } from "../../../components/ui";
import { useDevT } from "../dev.strings";

interface Props {
  id: string;
  name: string | null;
  email: string | null;
  className?: string;
}

/** A user as name + email; the raw id sits in the tooltip and behind a copy button. A missing name means the account was deleted. */
export function UserRef({ id, name, email, className }: Props) {
  const tr = useDevT();
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard?.writeText(id).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }, () => undefined); // refused (insecure context / permissions): the id is still in the tooltip
  };
  return (
    <span className={cn("inline-flex min-w-0 max-w-full items-center gap-1.5 align-middle", className)} title={id}>
      <span className="min-w-0 truncate">
        <span className={cn("font-medium text-foreground", !name && "italic")}>{name ?? tr("audit.deletedUser")}</span>
        {email && <span className="text-muted-foreground"> · {email}</span>}
      </span>
      <button
        type="button"
        onClick={copy}
        aria-label={tr("audit.copyId", { id })}
        className="inline-grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
      >
        {copied ? <Check className="size-3.5 text-chart-2" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
      </button>
    </span>
  );
}
