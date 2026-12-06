import { useEffect, useRef } from "react";
import { usePrefersReducedMotion } from "../../../lib/use-reduced-motion";

const PIECES = 40;
const HUES = [268, 190, 160, 320, 45];

/** A one-shot burst of confetti from the centre of its box (Web Animations API, no CSS needed). Static when motion is reduced. */
export function Confetti() {
  const box = useRef<HTMLDivElement>(null);
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    const el = box.current;
    if (!el || reduced) return;
    const animations = Array.from({ length: PIECES }, (_, i) => {
      const piece = document.createElement("span");
      const hue = HUES[i % HUES.length] ?? 268;
      piece.style.cssText = `position:absolute;left:50%;top:40%;width:${6 + (i % 3) * 2}px;height:${10 + (i % 4) * 2}px;border-radius:2px;background:hsl(${hue} 90% 62%)`;
      el.append(piece);
      const angle = (i / PIECES) * Math.PI * 2 + (i % 5) * 0.2;
      const spread = 90 + (i % 7) * 26;
      const x = Math.cos(angle) * spread;
      const y = Math.sin(angle) * spread - 60;
      return piece.animate(
        [
          { transform: "translate(-50%,-50%) rotate(0deg) scale(0.6)", opacity: 1 },
          { transform: `translate(calc(-50% + ${x}px), calc(-50% + ${y}px)) rotate(${(i % 2 ? 1 : -1) * (180 + i * 14)}deg) scale(1)`, opacity: 1, offset: 0.55 },
          { transform: `translate(calc(-50% + ${x * 1.15}px), calc(-50% + ${y + 140}px)) rotate(${(i % 2 ? 1 : -1) * (360 + i * 20)}deg) scale(0.9)`, opacity: 0 },
        ],
        { duration: 1500 + (i % 6) * 160, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" },
      );
    });
    return () => {
      for (const a of animations) a.cancel();
      el.replaceChildren();
    };
  }, [reduced]);

  return <div ref={box} aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden" />;
}
