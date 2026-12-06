import { useTranslation } from "react-i18next";
import { isRouteErrorResponse, Link, useRouteError } from "react-router";
import { Orb } from "../components/orb";
import { Brand } from "../components/shell/brand";
import "./routes.strings";

type Kind = "notFound" | "forbidden" | "serverError";

const HUES: Record<Kind, [number, number]> = { notFound: [268, 190], forbidden: [32, 330], serverError: [350, 20] };

/** Full-screen friendly status page: orb, big code, explanation and next steps. */
function StatusPage({ kind }: { kind: Kind }) {
  const { t } = useTranslation("routes");
  return (
    <div className="relative isolate grid min-h-dvh place-items-center overflow-hidden px-4 py-10">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 grid place-items-center opacity-40 blur-3xl">
        <Orb hues={HUES[kind]} size={520} floating />
      </div>
      <main className="glass rise flex w-full max-w-lg flex-col items-center gap-5 p-8 text-center sm:p-10">
        <Brand />
        <Orb hues={HUES[kind]} size={88} floating />
        <p className="font-display bg-gradient-to-r from-violet-500 to-cyan-400 bg-clip-text text-6xl font-bold text-transparent">{t(`${kind}.code`)}</p>
        <h1 className="font-display text-2xl font-bold">{t(`${kind}.title`)}</h1>
        <p className="text-muted">{t(`${kind}.body`)}</p>
        <div className="flex flex-wrap justify-center gap-3">
          {kind === "serverError" ? (
            <button type="button" className="btn-primary" onClick={() => window.location.reload()}>
              {t("actions.retry")}
            </button>
          ) : (
            <button type="button" className="btn" onClick={() => window.history.back()}>
              {t("actions.back")}
            </button>
          )}
          <Link to="/" className={kind === "serverError" ? "btn" : "btn-primary"}>
            {t("actions.home")}
          </Link>
        </div>
      </main>
    </div>
  );
}

export const NotFoundPage = () => <StatusPage kind="notFound" />;
export const ForbiddenPage = () => <StatusPage kind="forbidden" />;
export const ServerErrorPage = () => <StatusPage kind="serverError" />;

/** Router `errorElement`: maps thrown 404/403 responses to their pages, everything else to the 500 page. */
export function RouteErrorBoundary() {
  const error = useRouteError();
  if (isRouteErrorResponse(error)) {
    if (error.status === 404) return <NotFoundPage />;
    if (error.status === 403) return <ForbiddenPage />;
  }
  console.error("Route error", error);
  return <ServerErrorPage />;
}
