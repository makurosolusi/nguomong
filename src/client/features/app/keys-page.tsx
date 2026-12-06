import { AlertTriangle, Plus, RefreshCw } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { Orb } from "../../components/orb";
import { Toaster } from "../../components/toaster";
import { Button, Skeleton, Tabs, TabsContent, TabsList, TabsTrigger } from "../../components/ui";
import "./app.strings";
import { CreateKeyDialog } from "./components/create-key-dialog";
import { KeysList } from "./components/keys-list";
import { UsageSection } from "./components/usage-section";
import { useKeys } from "./lib/app-queries";
import { useAppFormat } from "./lib/use-app-format";

const TABS = ["keys", "usage"] as const;

function KeysEmpty({ onCreate }: { onCreate: () => void }) {
  const { t } = useTranslation("app");
  return (
    <div className="card grid justify-items-center gap-4 px-6 py-14 text-center">
      <Orb hues={[268, 190]} size={72} floating />
      <div className="grid gap-1">
        <h3 className="font-display text-lg font-semibold">{t("keys.empty.title")}</h3>
        <p className="max-w-md text-sm text-muted">{t("keys.empty.body")}</p>
      </div>
      <Button variant="gradient" onClick={onCreate}>
        <Plus className="size-4" aria-hidden="true" />
        {t("keys.empty.cta")}
      </Button>
    </div>
  );
}

/** `/app/keys`: the user's API keys (list, create, revoke) and, on the second tab, their usage. */
export function KeysPage() {
  const { t } = useTranslation("app");
  const f = useAppFormat();
  const keys = useKeys();
  const [params, setParams] = useSearchParams();
  const [creating, setCreating] = useState(false);
  const tab = TABS.find((x) => x === params.get("tab")) ?? "keys";
  const keyNames = useMemo(() => new Map((keys.data ?? []).map((k) => [k.id, k.name || t("keys.unnamed")])), [keys.data, t]);

  const setTab = (next: string) =>
    setParams((p) => {
      const n = new URLSearchParams(p);
      if (next === "keys") n.delete("tab");
      else n.set("tab", next);
      return n;
    }, { replace: true });

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-6 p-4 sm:p-6 lg:p-8">
      <Toaster />
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold sm:text-3xl">{t("keys.title")}</h1>
          <p className="text-sm text-muted">{t("keys.subtitle")}</p>
        </div>
        <Button variant="gradient" onClick={() => setCreating(true)}>
          <Plus className="size-4" aria-hidden="true" />
          {t("keys.create")}
        </Button>
      </header>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList aria-label={t("keys.title")}>
          <TabsTrigger value="keys">{t("keys.tabKeys")}</TabsTrigger>
          <TabsTrigger value="usage">{t("keys.tabUsage")}</TabsTrigger>
        </TabsList>

        <TabsContent value="keys" className="grid gap-3">
          {keys.isPending ? (
            <div className="grid gap-3" aria-busy="true" aria-label={t("keys.caption")}>
              {[0, 1, 2].map((i) => <Skeleton key={i} className="h-20 w-full rounded-card" />)}
            </div>
          ) : keys.isError ? (
            <div role="alert" className="card grid justify-items-center gap-3 px-6 py-10 text-center">
              <AlertTriangle className="size-7 text-danger" aria-hidden="true" />
              <p className="text-sm">{t("keys.loadError")}</p>
              <Button onClick={() => void keys.refetch()} loading={keys.isFetching}>
                <RefreshCw className="size-4" aria-hidden="true" />
                {t("keys.retry")}
              </Button>
            </div>
          ) : keys.data.length === 0 ? (
            <KeysEmpty onCreate={() => setCreating(true)} />
          ) : (
            <>
              <p className="text-xs text-muted" aria-live="polite">{t("keys.count", { count: keys.data.length, formattedCount: f.number(keys.data.length) })}</p>
              <KeysList keys={keys.data} />
            </>
          )}
        </TabsContent>

        <TabsContent value="usage">
          <UsageSection keyNames={keyNames} />
        </TabsContent>
      </Tabs>

      {creating && <CreateKeyDialog onClose={() => setCreating(false)} />}
    </div>
  );
}
