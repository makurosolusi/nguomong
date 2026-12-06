export const ONBOARDING_STEPS = ["key", "playground", "docs"] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

export interface OnboardingFacts {
  /** The user owns at least one API key. */
  hasKey: boolean;
  /** Usage shows a playground (session) request, or the user opened the playground from here. */
  triedPlayground: boolean;
  /** The user followed the API docs card. */
  openedDocs: boolean;
}

/** Steps still to do, in order. Empty = the onboarding section disappears. */
export function pendingSteps(f: OnboardingFacts): OnboardingStep[] {
  const done: Record<OnboardingStep, boolean> = { key: f.hasKey, playground: f.triedPlayground, docs: f.openedDocs };
  return ONBOARDING_STEPS.filter((s) => !done[s]);
}

/** localStorage keys: a click is the only signal for "tried the playground" before any usage exists, and for "read the docs". */
export const FLAG_PLAYGROUND = "nguomong.app.playground-visited";
export const FLAG_DOCS = "nguomong.app.docs-opened";
/** The playground restores its text from this key on mount (see playground `use-composer-state`). */
export const PLAYGROUND_TEXT_KEY = "nguomong.text";

export const readFlag = (storage: Pick<Storage, "getItem">, key: string): boolean => storage.getItem(key) === "1";
export const writeFlag = (storage: Pick<Storage, "setItem">, key: string): void => storage.setItem(key, "1");

/** Time-of-day greeting bucket (local hour). */
export function dayPart(hour: number): "morning" | "afternoon" | "evening" {
  if (hour < 12) return "morning";
  return hour < 18 ? "afternoon" : "evening";
}

/** First word of a display name; falls back to the email's local part. */
export function firstName(name: string, email: string): string {
  const n = name.trim().split(/\s+/)[0];
  return n || email.split("@")[0] || email;
}
