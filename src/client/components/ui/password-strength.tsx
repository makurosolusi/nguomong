import { cn } from "./cn";
import { scorePassword, type StrengthScore } from "./password-strength.logic";
import { useUiT } from "./ui.strings";

const BAR_COLORS = ["bg-danger", "bg-danger", "bg-amber-500", "bg-accent-b", "bg-ok"] as const;

/** Four-segment meter with a text label (never colour alone). Announces changes politely. */
export function PasswordStrength({ password, className }: { password: string; className?: string }) {
  const tr = useUiT();
  const score: StrengthScore = scorePassword(password);
  return (
    <div className={cn("grid gap-1.5", className)}>
      <div className="flex gap-1.5" aria-hidden="true">
        {[1, 2, 3, 4].map((seg) => (
          <span
            key={seg}
            className={cn("h-1.5 flex-1 rounded-full bg-line transition-colors duration-300", password && score >= seg && BAR_COLORS[score])}
          />
        ))}
      </div>
      <p className="text-xs text-muted" aria-live="polite">
        {tr("strength.label")}
        {password && <>: <span className="font-medium text-fg">{tr(`strength.s${score}`)}</span></>}
      </p>
    </div>
  );
}
