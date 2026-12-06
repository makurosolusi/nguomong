import { Pause, Play, RotateCcw } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

/** Sticky bottom bar for small screens: the big Generate/Stop button plus play/pause within thumb reach. */
export function MobileBar({ children }: { children: ReactNode }) {
  return (
    <div
      className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-3 border-t border-border px-4 pt-3 backdrop-blur-xl lg:hidden"
      style={{ background: "color-mix(in srgb, var(--background) 82%, transparent)", paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}
    >
      {children}
    </div>
  );
}

MobileBar.Play = function MobilePlay({ enabled, playing, ended, onToggle }: { enabled: boolean; playing: boolean; ended: boolean; onToggle: () => void }) {
  const { t } = useTranslation();
  const Icon = ended ? RotateCcw : playing ? Pause : Play;
  const label = ended ? t("player.replay") : playing ? t("player.pause") : t("player.play");
  return (
    <button type="button" className="btn size-12 shrink-0 !rounded-full !p-0" onClick={onToggle} disabled={!enabled} aria-label={label}>
      <Icon className="size-5" aria-hidden="true" fill={Icon === Play ? "currentColor" : "none"} />
    </button>
  );
};
