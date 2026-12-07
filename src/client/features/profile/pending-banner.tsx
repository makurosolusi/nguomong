import { Hourglass, RefreshCw } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router";
import { toast } from "sonner";
import { Badge, Button } from "../../components/ui";
import { REDIRECT_PARAM, safeRedirect } from "../../routes/access";
import { loadSession } from "../../routes/session";
import { refreshSession } from "../auth/auth.client";
import "./profile.strings";

/** Where an account lands once approved when it did not come from a specific page. */
const AFTER_APPROVAL_PATH = "/app";

/** Banner for an account waiting for approval: states the status and re-reads the session on demand; on approval it opens the page the user first asked for. */
export function PendingBanner() {
  const { t } = useTranslation("profile");
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [checking, setChecking] = useState(false);

  const check = async () => {
    setChecking(true);
    try {
      await refreshSession();
      const session = await loadSession();
      if (session.user?.approvalStatus === "pending") {
        toast.info(t("pending.stillWaiting"));
        return;
      }
      toast.success(t("pending.approved"));
      await navigate(safeRedirect(params.get(REDIRECT_PARAM)) ?? AFTER_APPROVAL_PATH);
    } catch (e) {
      toast.error(t("pending.checkFailed", { message: e instanceof Error ? e.message : String(e) }));
    } finally {
      setChecking(false);
    }
  };

  return (
    <section role="status" aria-labelledby="pending-title" className="flex flex-wrap items-start gap-4 rounded-2xl border border-warning/40 bg-warning/10 p-4 sm:p-5">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-warning text-warning-foreground">
        <Hourglass className="size-5" aria-hidden="true" />
      </span>
      <div className="grid min-w-0 flex-1 gap-1.5">
        <h2 id="pending-title" className="font-display text-lg font-semibold">
          {t("pending.title")}
        </h2>
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          {t("pending.status")} <Badge variant="warning">{t("pending.statusValue")}</Badge>
        </p>
        <p className="text-sm text-muted-foreground">{t("pending.body")}</p>
      </div>
      <Button variant="outline" loading={checking} onClick={() => void check()} className="w-full sm:w-auto">
        <RefreshCw className="size-4" aria-hidden="true" />
        {t("pending.check")}
      </Button>
    </section>
  );
}
