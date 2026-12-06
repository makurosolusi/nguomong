import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { canonicalOrigin } from "../../../lib/base-url";
import { saveDraft, type SetupSnapshot } from "../lib/api";
import { DEFAULT_APP_NAME, type BasicsValues } from "../lib/forms";
import { nextStep, prevStep, resumeStep, stepsFor, WIZARD_STEPS, type WizardStep } from "../lib/steps";
import { useSetupAssets, type SetupAssets } from "./use-setup-assets";

export interface Wizard {
  steps: WizardStep[];
  step: WizardStep;
  basics: BasicsValues;
  /** Google can sign the owner in: credentials from the environment, saved earlier, or saved and tested here. */
  googleReady: boolean;
  assets: SetupAssets;
  /** True while a step transition is being saved. */
  saving: boolean;
  /** Jumps to a step without saving (back button, review edit links). */
  goTo: (step: WizardStep) => void;
  back: () => void;
  /** Saves the draft with the next step, then moves there. Stays put and says why when saving fails. */
  advance: (values?: BasicsValues) => Promise<void>;
  markGoogleReady: () => void;
}

function initialBasics(snapshot: SetupSnapshot, lang: string): BasicsValues {
  const draft = snapshot.wizard;
  return {
    appName: draft?.appName ?? DEFAULT_APP_NAME,
    baseUrl: draft?.baseUrl ?? canonicalOrigin(location.origin),
    defaultLocale: draft?.defaultLocale ?? (lang.startsWith("id") ? "id" : "en"),
  };
}

/** The wizard's state machine: which step is on screen, the Basics values, and draft persistence. */
/** `refresh` re-reads the server state after a draft save (the Google redirect URI follows the saved base URL). */
export function useWizard(snapshot: SetupSnapshot, refresh?: () => Promise<unknown>): Wizard {
  const { t, i18n } = useTranslation("setup");
  const steps = stepsFor(snapshot.google);
  const [picked, setPicked] = useState<WizardStep | null>(null);
  const step = picked && steps.includes(picked) ? picked : resumeStep(snapshot.wizard?.step, steps);
  const [basics, setBasics] = useState<BasicsValues>(() => initialBasics(snapshot, i18n.language));
  const [googleSaved, setGoogleSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const assets = useSetupAssets(WIZARD_STEPS.indexOf(step) >= WIZARD_STEPS.indexOf("engine"));

  const advance = useCallback(
    async (values: BasicsValues = basics) => {
      const to = nextStep(steps, step);
      setSaving(true);
      try {
        await saveDraft({ ...values, step: to });
        setBasics(values);
        setPicked(to);
        void refresh?.();
      } catch (err) {
        toast.error(t("common.saveFailed", { message: err instanceof Error ? err.message : String(err) }));
      } finally {
        setSaving(false);
      }
    },
    [basics, step, steps, t, refresh],
  );

  return {
    steps,
    step,
    basics,
    googleReady: Boolean(snapshot.google?.configured || snapshot.google?.fromEnv || googleSaved),
    assets,
    saving,
    goTo: setPicked,
    back: () => setPicked(prevStep(steps, step)),
    advance,
    markGoogleReady: () => setGoogleSaved(true),
  };
}
