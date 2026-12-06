import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from "react";
import { useTranslation } from "react-i18next";
import { useFormat } from "../../../lib/use-format";
import { usePrefersReducedMotion } from "../../../lib/use-reduced-motion";
import { usePlayerClock } from "../hooks/use-player-clock";
import type { PcmPlayer } from "../lib/player";

const BAR = 3;
const GAP = 2;
const MIN_VIEW_SEC = 4; // keeps the first words from stretching across the whole canvas
const SEEK_STEP_SEC = 2;

interface Colors {
  a: string;
  b: string;
  line: string;
  fg: string;
}

function readColors(): Colors {
  const css = getComputedStyle(document.documentElement);
  const v = (n: string) => css.getPropertyValue(n).trim();
  return { a: v("--primary"), b: v("--chart-2"), line: v("--border"), fg: v("--foreground") };
}

interface Props {
  player: PcmPlayer | null;
  /** True while audio is still arriving. */
  streaming: boolean;
  /** Re-reads theme colors when this changes. */
  themeKey: string;
  className?: string;
}

/** Canvas waveform that draws as audio arrives, tints what has played, and seeks on click, drag or arrow keys. */
export function Waveform({ player, streaming, themeKey, className }: Props) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const reduced = usePrefersReducedMotion();
  const clock = usePlayerClock(player, 250);
  const canvas = useRef<HTMLCanvasElement>(null);
  const colors = useRef<Colors | null>(null);
  const dragging = useRef(false);

  useEffect(() => {
    colors.current = readColors();
  }, [themeKey]);

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    let raf = 0;
    let last = "";
    const draw = (now: number) => {
      const dpr = window.devicePixelRatio || 1;
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr)) {
        el.width = Math.round(w * dpr);
        el.height = Math.round(h * dpr);
        last = "";
      }
      const c = colors.current ?? readColors();
      const pos = player?.position ?? 0;
      const dur = player?.duration ?? 0;
      const peaks = player?.peaks.length ?? 0;
      const sig = `${w}|${h}|${pos.toFixed(3)}|${dur}|${peaks}|${themeKey}|${player ? "p" : reduced ? "r" : Math.floor(now / 16)}`;
      if (sig !== last) {
        last = sig;
        paint(ctx, w, h, dpr, c, player, now, reduced);
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [player, themeKey, reduced]);

  const seekFromPointer = (e: PointerEvent<HTMLDivElement>) => {
    if (!player || player.duration === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const view = Math.max(player.duration, MIN_VIEW_SEC);
    player.seek(((e.clientX - rect.left) / rect.width) * view);
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!player) return;
    const step: Record<string, number> = { ArrowRight: SEEK_STEP_SEC, ArrowUp: SEEK_STEP_SEC, ArrowLeft: -SEEK_STEP_SEC, ArrowDown: -SEEK_STEP_SEC };
    if (e.key in step) player.seek(player.position + (step[e.key] ?? 0));
    else if (e.key === "Home") player.seek(0);
    else if (e.key === "End") player.seek(player.duration);
    else return;
    e.preventDefault();
  };

  return (
    <div
      role="slider"
      tabIndex={player ? 0 : -1}
      aria-label={t("player.waveform")}
      aria-valuemin={0}
      aria-valuemax={Math.round(clock.duration * 10) / 10}
      aria-valuenow={Math.round(clock.position * 10) / 10}
      aria-valuetext={t("player.waveformValue", { position: fmt.clock(clock.position), duration: fmt.clock(clock.duration) })}
      aria-disabled={!player}
      aria-busy={streaming}
      onKeyDown={onKey}
      onPointerDown={(e) => {
        dragging.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        seekFromPointer(e);
      }}
      onPointerMove={(e) => dragging.current && seekFromPointer(e)}
      onPointerUp={() => (dragging.current = false)}
      className={`relative touch-none overflow-hidden rounded-xl ${player ? "cursor-pointer" : ""} ${className ?? ""}`}
    >
      <canvas ref={canvas} className="block h-full w-full" />
    </div>
  );
}

function paint(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  dpr: number,
  c: Colors,
  player: PcmPlayer | null,
  now: number,
  reduced: boolean,
): void {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const mid = h / 2;
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, c.a);
  grad.addColorStop(1, c.b);

  if (!player || player.peaks.length === 0) {
    // Idle: a calm line that breathes (static when motion is reduced).
    const amp = reduced ? 2 : 2 + 2.5 * (Math.sin(now / 900) + 1);
    ctx.fillStyle = grad;
    ctx.globalAlpha = 0.55;
    const cols = Math.floor(w / (BAR + GAP));
    for (let i = 0; i < cols; i++) {
      const wave = reduced ? 0 : Math.sin(i / 5 + now / 700) * amp * 0.5;
      const height = Math.max(2, amp + wave);
      ctx.fillRect(i * (BAR + GAP), mid - height / 2, BAR, height);
    }
    ctx.globalAlpha = 1;
    return;
  }

  const view = Math.max(player.duration, MIN_VIEW_SEC);
  const cols = Math.floor(w / (BAR + GAP));
  const perSec = player.peaks.length / Math.max(player.duration, 0.01);
  const playedX = (player.position / view) * w;
  for (let i = 0; i < cols; i++) {
    const x = i * (BAR + GAP);
    const t0 = (x / w) * view;
    if (t0 > player.duration) break;
    const from = Math.floor(t0 * perSec);
    const to = Math.max(from + 1, Math.floor(((x + BAR + GAP) / w) * view * perSec));
    let peak = 0;
    for (let k = from; k < to && k < player.peaks.length; k++) peak = Math.max(peak, player.peaks[k] ?? 0);
    const height = Math.max(3, Math.pow(peak, 0.7) * (h - 12));
    ctx.fillStyle = grad;
    ctx.globalAlpha = x + BAR <= playedX ? 1 : 0.32;
    ctx.beginPath();
    ctx.roundRect(x, mid - height / 2, BAR, height, 1.5);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Playhead
  ctx.fillStyle = c.fg;
  ctx.shadowColor = c.b;
  ctx.shadowBlur = reduced ? 0 : 10;
  ctx.fillRect(Math.min(playedX, w - 2), 4, 2, h - 8);
  ctx.shadowBlur = 0;
}
