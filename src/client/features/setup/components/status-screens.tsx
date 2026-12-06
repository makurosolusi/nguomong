import { AlertTriangle, LockKeyhole } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Button, Skeleton } from "../../../components/ui";
import { StepHeader } from "./step-frame";

/** Placeholder while the setup state loads: same footprint as the first screen, so nothing jumps. */
export function LoadingScreen() {
  const { t } = useTranslation("ui");
  return (
    <div role="status" aria-busy="true" className="grid gap-4">
      <span className="sr-only">{t("loading")}</span>
      <div className="flex items-start gap-3">
        <Skeleton className="size-10 rounded-xl" />
        <div className="grid flex-1 gap-2">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-4 w-full" />
        </div>
      </div>
      <Skeleton className="h-24 w-full rounded-xl" />
      <Skeleton className="h-24 w-full rounded-xl" />
      <Skeleton className="h-12 w-full rounded-xl" />
    </div>
  );
}

/** The state request failed (server down, off-contract answer). */
export function LoadErrorScreen({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation("setup");
  return (
    <div role="alert">
      <StepHeader icon={<AlertTriangle className="size-5" />} title={t("loadError.title")} body={t("loadError.body")} />
      <Button variant="gradient" onClick={onRetry}>
        {t("common.retry")}
      </Button>
    </div>
  );
}

/** Another visitor finished the claim first (404 on the setup routes, or 409 on claim). */
export function ClaimedScreen() {
  const { t } = useTranslation("setup");
  return (
    <div>
      <StepHeader icon={<LockKeyhole className="size-5" />} title={t("claimed.title")} body={t("claimed.body")} />
      <Button asChild variant="gradient" size="lg">
        <Link to="/login">{t("claimed.login")}</Link>
      </Button>
    </div>
  );
}
