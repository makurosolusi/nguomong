import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Phase } from "../hooks/use-synthesis";

/** After this long without any audio the engine is most likely cold-starting rather than just synthesizing. */
export const WAKING_AFTER_SEC = 4;

export function formatElapsed(sec: number): string {
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
}

export function statusKey(phase: Phase, chunkCount: number, elapsedSec: number): "player.status.retrying" | "composer.waking" | "composer.working" {
  if (phase === "retrying") return "player.status.retrying";
  return phase === "connecting" && chunkCount === 0 && elapsedSec >= WAKING_AFTER_SEC ? "composer.waking" : "composer.working";
}

/** Live status beside the Stop button: spinner, what is happening, which sentence the engine is on and elapsed time. */
export function GenerationStatus({ phase, chunkCount, retryIn }: { phase: Phase; chunkCount: number; retryIn: number }) {
  const { t } = useTranslation();
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <p role="status" aria-live="polite" className="flex items-center gap-2 text-sm text-muted-foreground">
      <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden="true" />
      <span>
        {t(statusKey(phase, chunkCount, elapsed), { count: retryIn })}
        {chunkCount > 0 && ` · ${t("composer.sentence", { count: chunkCount })}`}
      </span>
      {/* Ticks every second, so it stays out of the live region's announcements. */}
      <span aria-hidden="true" className="font-mono text-xs tabular-nums">
        {formatElapsed(elapsed)}
      </span>
    </p>
  );
}
