import { Check } from "lucide-react";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Orb } from "../../../components/orb";
import { Button } from "../../../components/ui";
import { Confetti } from "./confetti";

/** How long the celebration stays before the automatic redirect. */
const REDIRECT_DELAY_MS = 2400;

/** Claim finished: confetti, a glowing orb, then the redirect to /dev (or sooner with the button). */
export function SuccessScreen({ onContinue }: { onContinue: () => void }) {
  const { t } = useTranslation("setup");
  useEffect(() => {
    const timer = setTimeout(onContinue, REDIRECT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [onContinue]);

  return (
    <div className="relative flex flex-col items-center gap-5 py-6 text-center" role="status" aria-live="polite">
      <Confetti />
      <div className="relative">
        <span className="pulse-ring absolute inset-0" aria-hidden="true" />
        <Orb hues={[160, 190]} size={88} floating />
        <span className="absolute inset-0 grid place-items-center text-white drop-shadow" aria-hidden="true">
          <Check className="size-9" strokeWidth={3} />
        </span>
      </div>
      <div className="space-y-1.5">
        <h2 className="font-display text-2xl font-bold tracking-tight">{t("success.title")}</h2>
        <p className="text-sm text-muted-foreground">{t("success.body")}</p>
      </div>
      <Button variant="outline" onClick={onContinue}>
        {t("success.go")}
      </Button>
    </div>
  );
}
