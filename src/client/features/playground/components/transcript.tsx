import clsx from "clsx";
import { useMemo } from "react";
import { activeChunkIndex, locateSegments, sliceByRanges, type ChunkInfo } from "../lib/highlight";

interface Props {
  text: string;
  chunks: ChunkInfo[];
  /** Current playback time in seconds. */
  position: number;
  playing: boolean;
  onSeek: (sec: number) => void;
}

/** Read-only view of the input where the sentence being spoken is highlighted; clicking a sentence seeks to it. */
export function Transcript({ text, chunks, position, playing, onSeek }: Props) {
  const pieces = useMemo(() => sliceByRanges(text, locateSegments(text, chunks)), [text, chunks]);
  const active = activeChunkIndex(
    chunks.map((c) => c.startSec),
    position,
  );
  return (
    <p className="min-h-40 text-base leading-8 whitespace-pre-wrap" data-testid="transcript">
      {pieces.map((p, i) =>
        p.index < 0 ? (
          <span key={i} className="text-muted-foreground">
            {p.text}
          </span>
        ) : (
          // A span (not <button>) so long sentences wrap like normal text.
          <span
            key={i}
            role="button"
            tabIndex={0}
            onClick={() => onSeek(chunks[p.index]?.startSec ?? 0)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSeek(chunks[p.index]?.startSec ?? 0);
              }
            }}
            aria-current={p.index === active && playing ? "true" : undefined}
            className={clsx(
              "cursor-pointer rounded-md px-0.5 transition-[background,color,box-shadow] duration-200 ease-out [box-decoration-break:clone]",
              p.index === active
                ? "bg-primary/20 text-foreground shadow-[inset_0_-2px_0_var(--primary)]"
                : p.index < active
                  ? "text-foreground/80 hover:bg-secondary"
                  : "text-foreground hover:bg-secondary",
            )}
          >
            {p.text}
          </span>
        ),
      )}
    </p>
  );
}
