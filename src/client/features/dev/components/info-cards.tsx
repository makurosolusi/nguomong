import { Boxes, Cpu, Database, GitCommitHorizontal, KeyRound, Layers, type LucideIcon } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router";
import type { ReadyView } from "../../../../shared/ops.schema";
import { Badge, cn } from "../../../components/ui";
import { useFormat } from "../../../lib/use-format";
import { UserRef } from "./user-ref";
import { formatUptime, liveUptime } from "../dev.logic";
import { useDevT } from "../dev.strings";
import type { DevInfo, SourceKind } from "../dev.types";

const SECOND_MS = 1000;
const SOURCE_COLORS: Record<SourceKind, string> = {
  flag: "bg-chart-1", env: "bg-chart-2", envfile: "bg-chart-3", autoenv: "bg-chart-4", db: "bg-primary", default: "bg-border",
};
const SOURCE_ORDER: SourceKind[] = ["flag", "env", "envfile", "autoenv", "db", "default"];

export function InfoCard({ icon: Icon, title, children, className }: { icon: LucideIcon; title: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn("card p-5", className)}>
      <h2 className="mb-4 flex items-center gap-2 font-display text-sm font-semibold tracking-wide text-muted-foreground uppercase">
        <Icon className="size-4 text-primary" aria-hidden="true" />
        {title}
      </h2>
      <dl className="grid gap-3">{children}</dl>
    </section>
  );
}

export function Row({ label, children, mono }: { label: string; children: ReactNode; mono?: boolean }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className={cn("min-w-0 break-all text-right text-sm font-medium", mono && "font-mono text-[0.8rem]")}>{children}</dd>
    </div>
  );
}

/** Ticks once a second so the uptime and "updated" labels stay live between fetches. */
export function useNow(intervalMs = SECOND_MS): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export function BuildCard({ info }: { info: DevInfo }) {
  const tr = useDevT();
  const f = useFormat();
  return (
    <InfoCard icon={GitCommitHorizontal} title={tr("info.build.title")}>
      <Row label={tr("info.build.version")}>
        <span className="font-display text-lg font-semibold">v{info.version}</span>
      </Row>
      <Row label={tr("info.build.commit")} mono>{info.commit ? info.commit.slice(0, 10) : tr("info.build.dev")}</Row>
      {info.buildDate && <Row label={tr("info.build.date")}>{f.date(new Date(info.buildDate).getTime())}</Row>}
    </InfoCard>
  );
}

export function RuntimeCard({ info, fetchedAt }: { info: DevInfo; fetchedAt: number }) {
  const tr = useDevT();
  const now = useNow();
  return (
    <InfoCard icon={Cpu} title={tr("info.runtime.title")}>
      <Row label={tr("info.runtime.uptime")}>
        <span className="inline-flex items-center gap-2 font-mono text-base tabular-nums" aria-label={formatUptime(liveUptime(info.uptimeSec, fetchedAt, now))}>
          <span className="relative flex size-2" aria-hidden="true">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-chart-2 opacity-60 motion-reduce:hidden" />
            <span className="relative inline-flex size-2 rounded-full bg-chart-2" />
          </span>
          {formatUptime(liveUptime(info.uptimeSec, fetchedAt, now))}
        </span>
      </Row>
      <Row label={tr("info.runtime.mode")}>
        <Badge variant={info.mode === "production" ? "success" : "accent"}>{info.mode}</Badge>
      </Row>
      <Row label={tr("info.runtime.bun")} mono>{info.bun}</Row>
      <Row label={tr("info.runtime.platform")} mono>{info.platform} / {info.arch}</Row>
    </InfoCard>
  );
}

export function StorageCard({ info }: { info: DevInfo }) {
  const tr = useDevT();
  const f = useFormat();
  return (
    <InfoCard icon={Database} title={tr("info.storage.title")}>
      <Row label={tr("info.storage.dataDir")} mono>{info.dataDir}</Row>
      <Row label={tr("info.storage.db")} mono>{info.db.path}</Row>
      <Row label={tr("info.storage.dbSize")}>{info.db.sizeBytes === null ? <span className="text-muted-foreground">{tr("info.storage.missing")}</span> : f.bytes(info.db.sizeBytes)}</Row>
    </InfoCard>
  );
}

const STATE_VARIANT = { ready: "success", downloading: "accent", loading: "accent", idle: "neutral", missing: "neutral", error: "danger" } as const;

export function EngineCard({ info, ready, readyFailed }: { info: DevInfo; ready: ReadyView | undefined; readyFailed: boolean }) {
  const tr = useDevT();
  const f = useFormat();
  const assets = ready?.assets ?? info.assets;
  const engine = ready?.engine ?? info.engine;
  const pct = assets.bytesTotal > 0 ? assets.bytesDone / assets.bytesTotal : 0;
  return (
    <InfoCard icon={Boxes} title={tr("info.engine.title")}>
      <Row label={tr("info.engine.assets")}>
        <Badge variant={STATE_VARIANT[assets.state]}>{tr(`info.engine.assetState.${assets.state}`)}</Badge>
      </Row>
      {assets.state === "downloading" && (
        <div>
          <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct * 100)} className="h-2 overflow-hidden rounded-full bg-secondary">
            <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${pct * 100}%` }} />
          </div>
          <p className="mt-1.5 flex justify-between text-xs text-muted-foreground tabular-nums">
            <span>{tr("info.engine.progress", { done: f.bytes(assets.bytesDone), total: f.bytes(assets.bytesTotal) })}</span>
            {assets.etaSec !== null && <span>{tr("info.engine.eta", { eta: f.eta(assets.etaSec) })}</span>}
          </p>
        </div>
      )}
      {assets.error && <p className="text-xs text-destructive">{assets.error}</p>}
      <Row label={tr("info.engine.engine")}>
        <Badge variant={STATE_VARIANT[engine.state]}>{tr(`info.engine.engineState.${engine.state}`)}</Badge>
      </Row>
      <Row label={tr("info.engine.workers")}>{tr("info.engine.warm", { warm: engine.warm, count: engine.workers })}</Row>
      <Row label={tr("info.engine.queue")}>{tr("info.engine.queueValue", { queued: engine.queued, active: engine.active })}</Row>
      {engine.error && <p className="text-xs text-destructive">{engine.error}</p>}
      {readyFailed && <p className="text-xs text-destructive">{tr("info.engine.unreachable")}</p>}
    </InfoCard>
  );
}

/** One stacked bar showing how many settings come from each source, with a legend. */
export function SourcesCard({ info }: { info: DevInfo }) {
  const tr = useDevT();
  const total = Object.values(info.configSources).reduce((a, b) => a + b, 0);
  const kinds = SOURCE_ORDER.filter((k) => (info.configSources[k] ?? 0) > 0);
  return (
    <InfoCard icon={Layers} title={tr("info.sources.title")}>
      <p className="-mt-1 text-sm text-muted-foreground">{tr("info.sources.hint", { count: total })}</p>
      <div className="flex h-3 overflow-hidden rounded-full bg-secondary" role="img" aria-label={kinds.map((k) => `${tr(`info.sources.kind.${k}`)} ${info.configSources[k]}`).join(", ")}>
        {kinds.map((k) => (
          <div key={k} className={cn("h-full transition-[flex-grow] duration-500", SOURCE_COLORS[k])} style={{ flexGrow: info.configSources[k] }} />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-sm">
        {kinds.map((k) => (
          <li key={k} className="inline-flex items-center gap-1.5">
            <span className={cn("size-2.5 rounded-full", SOURCE_COLORS[k])} aria-hidden="true" />
            {tr(`info.sources.kind.${k}`)}
            <span className="font-mono text-muted-foreground tabular-nums">{info.configSources[k]}</span>
          </li>
        ))}
      </ul>
      <Link to="/dev/settings" className="text-sm font-medium text-primary underline-offset-4 hover:underline">{tr("info.sources.manage")}</Link>
    </InfoCard>
  );
}

export function InstanceCard({ info }: { info: DevInfo }) {
  const tr = useDevT();
  const f = useFormat();
  const inst = info.instance;
  return (
    <InfoCard icon={KeyRound} title={tr("info.instance.title")}>
      {!inst ? (
        <p className="text-sm text-muted-foreground">{tr("info.instance.notClaimed")}</p>
      ) : (
        <>
          <Row label={tr("info.instance.state")}>
            <Badge variant={inst.state === "claimed" ? "success" : "neutral"}>{tr(`info.instance.states.${inst.state}`, { defaultValue: inst.state })}</Badge>
          </Row>
          {inst.ownerUserId && <Row label={tr("info.instance.owner")}><UserRef id={inst.ownerUserId} name={inst.ownerName} email={inst.ownerEmail} /></Row>}
          {inst.claimMethod && <Row label={tr("info.instance.method")}>{inst.claimMethod}</Row>}
          {inst.claimedAt && <Row label={tr("info.instance.claimedAt")}>{f.date(new Date(inst.claimedAt).getTime())}</Row>}
        </>
      )}
    </InfoCard>
  );
}
