import { Ban, Check, ShieldCheck, Trash2, UserX, type LucideIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { AdminUser } from "../../../../shared/admin.schema";
import { cn, Tooltip, TooltipContent, TooltipTrigger } from "../../../components/ui";
import { rowVerdicts, type PolicyActor, type RowAction } from "../lib/user-policy";

interface Props {
  user: AdminUser;
  actor: PolicyActor;
  onAction: (action: RowAction, user: AdminUser) => void;
}

/**
 * Inline approve / reject (pending accounts), ban / unban and delete buttons. A forbidden action stays focusable (aria-disabled) so its tooltip
 * can say why it is unavailable; a native `disabled` button would swallow hover and focus.
 */
export function UserRowActions({ user, actor, onAction }: Props) {
  const { t } = useTranslation("admin");
  const verdicts = rowVerdicts(actor, user);
  const waiting = user.approvalStatus === "pending" && !user.banned;
  const toggle: RowAction = user.banned ? "unban" : "ban";

  const button = (action: RowAction, Icon: LucideIcon, danger: boolean) => {
    const verdict = verdicts[action];
    const actionKey = action === "approve" && user.banned ? "approveAnyway" : action; // a rejected account is re-admitted, which is a heavier step
    const label = t("users.actions.for", { action: t(`users.actions.${actionKey}`), name: user.name });
    const reason = verdict.allowed ? null : t(`users.why.${verdict.reason}`);
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label={reason ? `${label}. ${reason}` : label}
            aria-disabled={reason ? true : undefined}
            onClick={() => verdict.allowed && onAction(action, user)}
            className={cn(
              "grid size-8 place-items-center rounded-lg transition-[background,color,transform] duration-150 focus-visible:outline-2 focus-visible:outline-ring",
              reason ? "cursor-not-allowed text-muted-foreground/60" : danger ? "text-muted-foreground hover:bg-destructive/10 hover:text-destructive active:scale-90" : "text-muted-foreground hover:bg-secondary hover:text-foreground active:scale-90",
            )}
          >
            <Icon className="size-4" aria-hidden="true" />
          </button>
        </TooltipTrigger>
        <TooltipContent>{reason ?? t(`users.actions.${actionKey}`)}</TooltipContent>
      </Tooltip>
    );
  };

  return (
    <div className="flex items-center justify-end gap-0.5">
      {user.approvalStatus === "pending" && button("approve", Check, false)}
      {waiting ? button("reject", UserX, true) : button(toggle, toggle === "ban" ? Ban : ShieldCheck, toggle === "ban")}
      {button("delete", Trash2, true)}
    </div>
  );
}
