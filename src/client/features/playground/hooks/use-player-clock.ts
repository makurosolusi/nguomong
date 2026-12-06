import { useEffect, useState } from "react";
import type { PcmPlayer } from "../lib/player";

export interface Clock {
  position: number;
  duration: number;
  playing: boolean;
  ended: boolean;
}

const IDLE: Clock = { position: 0, duration: 0, playing: false, ended: false };

/** Samples a player's transport state on a timer so React can render time, buttons and highlights. */
export function usePlayerClock(player: PcmPlayer | null, intervalMs = 100): Clock {
  const [clock, setClock] = useState<Clock>(IDLE);
  useEffect(() => {
    if (!player) {
      setClock(IDLE);
      return;
    }
    const read = () =>
      setClock((prev) => {
        const next = { position: player.position, duration: player.duration, playing: player.isPlaying, ended: player.hasEnded };
        return prev.position === next.position && prev.duration === next.duration && prev.playing === next.playing && prev.ended === next.ended
          ? prev
          : next;
      });
    read();
    const timer = setInterval(read, intervalMs);
    return () => clearInterval(timer);
  }, [player, intervalMs]);
  return clock;
}
