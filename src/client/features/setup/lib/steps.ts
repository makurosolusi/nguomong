import type { ClaimMode, WizardDraft } from "../../../../shared/setup.schema";

export type WizardStep = WizardDraft["step"];

/** Wizard order (PLAN/phase-2-design.md D18): the claim comes last so everything else is ready first. */
export const WIZARD_STEPS: readonly WizardStep[] = ["basics", "google", "engine", "review", "claim"];

/** Steps that apply to this instance: Google is skipped when its credentials come from the environment. */
export function stepsFor(google: { fromEnv: boolean } | null): WizardStep[] {
  return WIZARD_STEPS.filter((s) => s !== "google" || !google?.fromEnv);
}

/** Where to reopen: the saved step, or the nearest later one when that step no longer applies. */
export function resumeStep(saved: WizardStep | undefined, steps: readonly WizardStep[]): WizardStep {
  const first = steps[0] ?? "basics";
  if (!saved) return first;
  const from = WIZARD_STEPS.indexOf(saved);
  return WIZARD_STEPS.slice(from).find((s) => steps.includes(s)) ?? steps[steps.length - 1] ?? first;
}

export function nextStep(steps: readonly WizardStep[], current: WizardStep): WizardStep {
  return steps[Math.min(steps.indexOf(current) + 1, steps.length - 1)] ?? current;
}

export function prevStep(steps: readonly WizardStep[], current: WizardStep): WizardStep {
  return steps[Math.max(steps.indexOf(current) - 1, 0)] ?? current;
}

/** Which screen the first open shows: the owner-email sign-in, the token gate, or the wizard. */
export type EntryScreen = "owner" | "unlock" | "wizard";

export function entryScreen(mode: ClaimMode, claimSession: boolean): EntryScreen {
  if (mode === "owner_email") return "owner";
  if (mode === "token" && !claimSession) return "unlock";
  return "wizard";
}
