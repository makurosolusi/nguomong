import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useRouteLoaderData } from "react-router";
import type { Session } from "../../../shared/session.schema";
import { Toaster } from "../../components/toaster";
import { SHELL_ROUTE_ID } from "../../routes/shell-route";
import "./app.strings";
import { ActivityList } from "./components/activity-list";
import { CreateKeyDialog } from "./components/create-key-dialog";
import { EngineChip } from "./components/engine-chip";
import { KpiTiles } from "./components/kpi-tiles";
import { OnboardingCards } from "./components/onboarding-cards";
import { QuickComposer } from "./components/quick-composer";
import { useKeys, useWeekUsage } from "./lib/app-queries";
import { FLAG_DOCS, FLAG_PLAYGROUND, dayPart, firstName, pendingSteps, readFlag } from "./lib/onboarding.logic";
import { hasPlaygroundUse } from "./lib/usage.logic";

/** `/app`: greeting, quick composer, usage KPIs, recent activity and the onboarding cards. */
export function DashboardPage() {
  const { t } = useTranslation("app");
  const session = useRouteLoaderData(SHELL_ROUTE_ID) as Session | undefined;
  const keys = useKeys();
  const usage = useWeekUsage();
  const [creating, setCreating] = useState(false);
  const [, setFlagTick] = useState(0);
  const user = session?.user;

  const keyNames = useMemo(() => new Map((keys.data ?? []).map((k) => [k.id, k.name || t("keys.unnamed")])), [keys.data, t]);
  const refreshFlags = useCallback(() => setFlagTick((n) => n + 1), []);
  // Hidden until both lookups answered, so cards never flash and then vanish. The localStorage flags are read each render; `onFlag` re-renders.
  const pending =
    keys.data && usage.data
      ? pendingSteps({
          hasKey: keys.data.length > 0,
          triedPlayground: hasPlaygroundUse(usage.data.items) || readFlag(localStorage, FLAG_PLAYGROUND),
          openedDocs: readFlag(localStorage, FLAG_DOCS),
        })
      : [];

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-6 p-4 sm:p-6 lg:p-8">
      <Toaster />
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-1">
          <h1 className="font-display text-2xl font-semibold sm:text-3xl">
            {t(`greeting.${dayPart(new Date().getHours())}`, { name: user ? firstName(user.name, user.email) : "" })}
          </h1>
          <p className="text-sm text-muted">{t("subtitle")}</p>
        </div>
        <EngineChip />
      </header>

      <QuickComposer />
      <OnboardingCards pending={pending} onFlag={refreshFlags} onCreateKey={() => setCreating(true)} />
      <KpiTiles rows={usage.data?.items} loading={usage.isPending} error={usage.isError} onRetry={() => void usage.refetch()} />
      <ActivityList rows={usage.data?.items} loading={usage.isPending} keyNames={keyNames} />

      {creating && <CreateKeyDialog onClose={() => setCreating(false)} />}
    </div>
  );
}
