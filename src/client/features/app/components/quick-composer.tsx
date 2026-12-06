import { ArrowRight } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { Button, Textarea } from "../../../components/ui";
import { Orb } from "../../../components/orb";
import { MAX_INPUT_CHARS } from "../../playground/lib/settings";
import { TEXT_KEY } from "../../playground/hooks/use-composer-state";
import { writeFlag, FLAG_PLAYGROUND } from "../lib/onboarding.logic";

const SAMPLES = ["greeting", "news", "story"] as const;

/** Mini composer: hands the text to the playground (which restores it from storage) and opens it. */
export function QuickComposer() {
  const { t } = useTranslation("app");
  const navigate = useNavigate();
  const labelId = useId();
  const [text, setText] = useState("");
  const trimmed = text.trim();

  const send = () => {
    if (!trimmed) return;
    localStorage.setItem(TEXT_KEY, trimmed);
    writeFlag(localStorage, FLAG_PLAYGROUND);
    void navigate("/playground");
  };

  return (
    <section aria-labelledby={labelId} className="card relative overflow-hidden p-5 sm:p-6">
      <div aria-hidden="true" className="pointer-events-none absolute -top-16 -right-16 size-56 rounded-full bg-primary/10 blur-3xl" />
      <div className="relative grid gap-4">
        <div className="flex items-center gap-3">
          <Orb hues={[268, 190]} size={36} floating />
          <h2 id={labelId} className="font-display text-lg font-semibold">{t("composer.title")}</h2>
        </div>
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <Textarea
            aria-labelledby={labelId}
            aria-describedby="quick-hint"
            rows={3}
            maxLength={MAX_INPUT_CHARS}
            value={text}
            placeholder={t("composer.placeholder")}
            className="resize-none"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              }
            }}
          />
          <div className="flex flex-wrap items-center gap-2">
            <span id="quick-hint" className="text-xs text-muted-foreground">{t("composer.hint")}</span>
            <span className="flex-1" />
            <span className="text-xs text-muted-foreground tabular-nums" aria-hidden="true">{t("composer.count", { count: text.length, max: MAX_INPUT_CHARS })}</span>
            <Button type="submit" variant="gradient" disabled={!trimmed}>
              {t("composer.submit")}
              <ArrowRight className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </form>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("composer.samples")}>
          <span className="text-xs text-muted-foreground">{t("composer.samples")}</span>
          {SAMPLES.map((s) => (
            <button key={s} type="button" className="rounded-full border border-border bg-secondary/70 px-3 py-1 text-xs text-muted-foreground transition-colors hover:border-primary/60 hover:text-foreground" onClick={() => setText(t(`composer.sampleText.${s}`))}>
              {t(`composer.sampleLabels.${s}`)}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
