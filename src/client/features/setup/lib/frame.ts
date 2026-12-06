import type { ClaimMode } from "../../../../shared/setup.schema";
import { stepsFor, type EntryScreen, type WizardStep } from "./steps";

export type FrameStep = WizardStep | "unlock" | "signin" | "done";

export interface Frame {
  /** Stepper entries in order; their labels live under `steps.<key>` in the setup namespace. */
  keys: FrameStep[];
  current: number;
}

interface FrameInput {
  mode: ClaimMode;
  screen: EntryScreen;
  /** Wizard steps that apply (Google skipped when it comes from the environment). */
  steps: readonly WizardStep[];
  step: WizardStep;
  /** The claim went through; the stepper shows everything complete. */
  done: boolean;
}

/** What the layout's stepper shows for the current screen. Token mode starts with "unlock", owner-email is a single step. */
export function frameFor({ mode, screen, steps, step, done }: FrameInput): Frame {
  if (screen === "owner") return { keys: ["signin"], current: 0 };
  const lead: FrameStep[] = mode === "token" ? ["unlock"] : [];
  if (screen === "unlock") return { keys: [...lead, ...stepsFor(null), "done"], current: 0 };
  const keys: FrameStep[] = [...lead, ...steps, "done"];
  return { keys, current: done ? keys.length - 1 : lead.length + Math.max(0, steps.indexOf(step)) };
}
