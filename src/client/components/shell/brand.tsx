import clsx from "clsx";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Orb } from "../orb";
import "./shell.strings";

/** Orb + product name; links to `/` (which routes to the role's default page). */
export function Brand({ compact = false, className }: { compact?: boolean; className?: string }) {
  const { t } = useTranslation("shell");
  return (
    <Link to="/" className={clsx("flex items-center gap-3 rounded-xl", className)}>
      <Orb hues={[268, 190]} size={32} floating />
      <span className={clsx("font-display text-lg font-bold tracking-tight", compact && "sr-only")}>{t("brand")}</span>
    </Link>
  );
}
