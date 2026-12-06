import { ChevronRight } from "lucide-react";
import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { breadcrumbsFor } from "./breadcrumb-path";
import "./shell.strings";

/** Breadcrumb trail for the current path; the last crumb is the current page. */
export function Breadcrumbs({ pathname }: { pathname: string }) {
  const { t } = useTranslation("shell");
  const crumbs = breadcrumbsFor(pathname);
  if (crumbs.length === 0) return null;
  return (
    <nav aria-label={t("a11y.breadcrumb")} className="min-w-0">
      <ol className="flex min-w-0 items-center gap-1 text-sm">
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1;
          const label = c.labelKey ? t(c.labelKey) : c.text;
          return (
            <Fragment key={c.to}>
              {i > 0 && <ChevronRight className="size-3.5 shrink-0 text-muted-foreground/70" aria-hidden="true" />}
              <li className={last ? "min-w-0 truncate font-medium text-foreground" : "hidden min-w-0 truncate text-muted-foreground sm:block"}>
                {last ? (
                  <span aria-current="page">{label}</span>
                ) : (
                  <Link to={c.to} className="rounded-md hover:text-foreground">
                    {label}
                  </Link>
                )}
              </li>
            </Fragment>
          );
        })}
      </ol>
    </nav>
  );
}
