import { Pause, RefreshCw, Search, SearchX, Terminal } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button, Input, Select, Switch, cn } from "../../../components/ui";
import { EmptyState, ErrorState, ListSkeleton, PageHeader } from "../components/page-chrome";
import { useDevT } from "../dev.strings";
import { LOG_LEVELS, type LogItem, type LogLevel } from "../dev.types";
import { LOG_ROW_CAP, useLogFeed } from "../use-log-feed";

const ALL = "__all__"; // Radix Select forbids an empty-string item value
const SEARCH_DEBOUNCE_MS = 350;
const LEVEL_STYLE: Record<LogLevel, { text: string; bar: string }> = {
  trace: { text: "text-muted-foreground", bar: "bg-border" },
  debug: { text: "text-muted-foreground", bar: "bg-muted-foreground/60" },
  info: { text: "text-chart-2", bar: "bg-chart-2/70" },
  warn: { text: "text-foreground", bar: "bg-warning" },
  error: { text: "text-destructive", bar: "bg-destructive" },
};

const clock = (iso: string) => {
  const d = new Date(iso);
  return `${d.toTimeString().slice(0, 8)}.${String(d.getMilliseconds()).padStart(3, "0")}`;
};

/** /dev/logs: the server's in-memory log ring, with live tail (paused while hovering), level filter and text search. */
export function DevLogsPage() {
  const tr = useDevT();
  const [live, setLive] = useState(true);
  const [hover, setHover] = useState(false);
  const [level, setLevel] = useState<LogLevel | undefined>();
  const [input, setInput] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setQ(input.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [input]);
  const filters = useMemo(() => ({ level, q }), [level, q]);
  const feed = useLogFeed(filters, live, hover);
  const levelOptions = [{ value: ALL, label: tr("logs.allLevels") }, ...LOG_LEVELS.map((l) => ({ value: l, label: tr(`logs.levels.${l}`) }))];

  const toolbar = (
    <>
      <label className="flex items-center gap-2 text-sm font-medium">
        <Switch checked={live} onCheckedChange={setLive} aria-label={tr("logs.live")} />
        {tr("logs.live")}
        {live && !hover && <span className="relative flex size-2" aria-hidden="true"><span className="absolute inline-flex size-full animate-ping rounded-full bg-chart-2 opacity-60 motion-reduce:hidden" /><span className="relative inline-flex size-2 rounded-full bg-chart-2" /></span>}
        {live && hover && <span className="inline-flex items-center gap-1 text-xs font-normal text-muted-foreground" role="status"><Pause className="size-3" aria-hidden="true" />{tr("logs.pausedAction")}</span>}
      </label>
      <Button variant="ghost" size="icon" className="size-8" aria-label={tr("common.refresh")} onClick={feed.refresh}>
        <RefreshCw className="size-4" aria-hidden="true" />
      </Button>
    </>
  );

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader icon={Terminal} title={tr("logs.title")} subtitle={tr("logs.subtitle")} actions={toolbar} />
      <div className="mb-4 flex flex-wrap gap-3">
        <Select value={level ?? ALL} onValueChange={(v) => setLevel(v === ALL ? undefined : (v as LogLevel))} options={levelOptions} aria-label={tr("logs.level")} className="h-10 w-full sm:w-48" />
        <div className="relative min-w-0 flex-1 basis-60">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input type="search" value={input} onChange={(e) => setInput(e.target.value)} placeholder={tr("logs.search")} aria-label={tr("logs.search")} spellCheck={false} className="pl-9 font-mono" />
        </div>
      </div>

      {feed.state === "error" ? (
        <ErrorState message={feed.error ?? ""} onRetry={feed.refresh} />
      ) : feed.state === "loading" ? (
        <ListSkeleton rows={8} className="[&>*]:h-8" />
      ) : feed.items.length === 0 ? (
        level || q ? <EmptyState icon={SearchX} title={tr("logs.noMatch")} /> : <EmptyState icon={Terminal} title={tr("logs.empty")} />
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card/90">
          <div className="flex items-center justify-between border-b border-border px-3 py-2 text-xs text-muted-foreground" aria-live="off">
            <span>{tr("logs.shown", { count: feed.items.length })}</span>
            {feed.items.length >= LOG_ROW_CAP && <span>{tr("logs.capped", { count: LOG_ROW_CAP })}</span>}
          </div>
          <ol
            className="max-h-[68dvh] overflow-auto font-mono text-[0.78rem] leading-5"
            onMouseEnter={() => setHover(true)}
            onMouseLeave={() => setHover(false)}
            onFocus={() => setHover(true)}
            onBlur={() => setHover(false)}
            aria-label={tr("logs.title")}
          >
            {feed.items.map((item) => (
              <LogLine key={item.id} item={item} />
            ))}
          </ol>
          {feed.hasOlder && (
            <div className="grid place-items-center border-t border-border p-2">
              <Button variant="ghost" size="sm" loading={feed.loadingOlder} onClick={() => void feed.loadOlder()}>{tr("logs.older")}</Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function LogLine({ item }: { item: LogItem }) {
  const tr = useDevT();
  const [open, setOpen] = useState(false);
  const style = LEVEL_STYLE[item.level];
  const fieldCount = Object.keys(item.fields).length;
  return (
    // content-visibility keeps off-screen lines cheap without a virtual-list dependency
    <li className="relative border-b border-border/50 last:border-0 [content-visibility:auto] [contain-intrinsic-size:auto_1.25rem]">
      <span className={cn("absolute inset-y-0 left-0 w-0.5", style.bar)} aria-hidden="true" />
      <button
        type="button"
        disabled={fieldCount === 0}
        aria-expanded={fieldCount === 0 ? undefined : open}
        aria-label={fieldCount === 0 ? undefined : open ? tr("logs.collapse") : tr("logs.expand")}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-baseline gap-2 py-0.5 pr-3 pl-3 text-left enabled:hover:bg-secondary/60 disabled:cursor-default"
      >
        <time dateTime={item.time} className="shrink-0 text-muted-foreground tabular-nums">{clock(item.time)}</time>
        <span className={cn("w-11 shrink-0 font-semibold uppercase", style.text)}>{item.level}</span>
        <span className={cn("min-w-0 flex-1 break-words", !open && "line-clamp-1")}>
          {item.msg}
          {!open && fieldCount > 0 && <span className="ml-2 text-muted-foreground">{JSON.stringify(item.fields)}</span>}
        </span>
      </button>
      {open && <pre className="mr-3 mb-1 ml-3 overflow-auto rounded-md bg-secondary/60 p-2 text-[0.72rem]">{JSON.stringify(item.fields, null, 2)}</pre>}
    </li>
  );
}
