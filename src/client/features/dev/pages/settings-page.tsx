import { useQueryClient } from "@tanstack/react-query";
import { RotateCcw, Search, SearchX, Settings, X } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { toast } from "sonner";
import { Toaster } from "../../../components/toaster";
import { ConfirmDialog } from "../../../components/confirm-dialog";
import { Button, Input, cn } from "../../../components/ui";
import { EmptyState, ErrorState, ListSkeleton, Notice, PageHeader } from "../components/page-chrome";
import { SettingRow } from "../components/setting-row";
import { GROUP_ORDER, groupSettings, settingGroup } from "../dev.logic";
import { devKeys, resetSetting, saveSetting, useDevSettings } from "../dev.queries";
import { useDevT } from "../dev.strings";
import type { DevSetting } from "../dev.types";

/** /dev/settings: every config key, grouped and searchable, with env-locked keys shown read-only. */
export function DevSettingsPage() {
  const tr = useDevT();
  const qc = useQueryClient();
  const { data, isPending, isError, error, refetch } = useDevSettings();
  const [params, setParams] = useSearchParams();
  const search = params.get("q") ?? "";
  const [group, setGroup] = useState<string | null>(null);
  const [dirtyKeys, setDirtyKeys] = useState<ReadonlySet<string>>(new Set());
  const [restartKeys, setRestartKeys] = useState<readonly string[]>([]);
  const [resetting, setResetting] = useState<DevSetting | null>(null);

  const setSearch = (q: string) => setParams(q ? { q } : {}, { replace: true });
  const onDirty = useCallback((key: string, dirty: boolean) => {
    setDirtyKeys((prev) => {
      if (prev.has(key) === dirty) return prev;
      const next = new Set(prev);
      if (dirty) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);

  const groups = useMemo(() => groupSettings(data ?? [], search, group), [data, search, group]);
  const presentGroups = useMemo(() => GROUP_ORDER.filter((g) => (data ?? []).some((s) => settingGroup(s.key) === g)), [data]);

  const save = async (key: string, value: string) => {
    const res = await saveSetting(key, value);
    if (res.restartRequired) setRestartKeys((k) => (k.includes(key) ? k : [...k, key]));
    await qc.invalidateQueries({ queryKey: devKeys.settings });
    toast.success(`${key}: ${tr("settings.saved")}`);
  };
  const reset = async () => {
    if (!resetting) return;
    const res = await resetSetting(resetting.key);
    if (res.restartRequired) setRestartKeys((k) => (k.includes(resetting.key) ? k : [...k, resetting.key]));
    await qc.invalidateQueries({ queryKey: devKeys.settings });
    toast.success(`${resetting.key}: ${tr("settings.resetDone")}`);
  };

  return (
    <div className="mx-auto w-full max-w-4xl">
      <PageHeader icon={Settings} title={tr("settings.title")} subtitle={tr("settings.subtitle")} actions={dirtyKeys.size > 0 ? <span className="rounded-full border border-accent/40 bg-accent/10 px-3 py-1 text-xs font-medium text-accent-text">{tr("settings.unsavedCount", { count: dirtyKeys.size })}</span> : undefined} />

      <div className="sticky top-0 z-10 -mx-1 mb-4 grid gap-3 bg-[color:var(--bg)]/85 px-1 py-2 backdrop-blur-md">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
          <Input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={tr("settings.search")} aria-label={tr("settings.search")} className="pl-9" />
        </div>
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" role="group" aria-label={tr("settings.title")}>
          {[null, ...presentGroups].map((g) => (
            <button
              key={g ?? "all"}
              type="button"
              aria-pressed={group === g}
              onClick={() => setGroup(g)}
              className={cn(
                "shrink-0 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                group === g ? "border-transparent bg-[image:var(--grad)] text-[color:var(--grad-ink)]" : "border-line text-muted hover:border-accent/60 hover:text-fg",
              )}
            >
              {g ? tr(`settings.groups.${g}`) : tr("common.all")}
            </button>
          ))}
        </div>
      </div>

      {restartKeys.length > 0 && (
        <div className="mb-4">
          <Notice icon={RotateCcw} title={tr("settings.restart")}>{tr("settings.restartBanner", { keys: restartKeys.join(", ") })}</Notice>
        </div>
      )}

      {isError ? (
        <ErrorState message={error.message} onRetry={() => void refetch()} />
      ) : isPending ? (
        <ListSkeleton rows={5} />
      ) : groups.length === 0 ? (
        <EmptyState icon={SearchX} title={tr("settings.noMatch")} hint={tr("settings.noMatchHint")}>
          <Button variant="outline" size="sm" onClick={() => { setSearch(""); setGroup(null); }}><X className="size-3.5" aria-hidden="true" />{tr("common.clear")}</Button>
        </EmptyState>
      ) : (
        <div className="grid gap-8">
          {groups.map(([g, items]) => (
            <section key={g} aria-labelledby={`grp-${g}`}>
              <h2 id={`grp-${g}`} className="mb-3 flex items-center gap-2 font-display text-sm font-semibold tracking-wide text-muted uppercase">
                {tr(`settings.groups.${g}`)}
                <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[0.7rem] tabular-nums">{items.length}</span>
              </h2>
              <ul className="grid gap-3">
                {items.map((item) => (
                  <SettingRow key={item.key} item={item} restartPending={restartKeys.includes(item.key)} onSave={save} onReset={setResetting} onDirty={onDirty} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={resetting !== null}
        onOpenChange={(open) => !open && setResetting(null)}
        title={tr("settings.resetTitle", { key: resetting?.key })}
        description={tr("settings.resetBody")}
        confirmLabel={tr("settings.resetConfirm")}
        onConfirm={reset}
      />
      <Toaster />
    </div>
  );
}
