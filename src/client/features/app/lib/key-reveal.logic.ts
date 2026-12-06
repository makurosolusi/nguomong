/**
 * Reveal-once state machine of a new API key. The plaintext exists only in `revealed`;
 * the server never returns it again, so leaving that state drops it for good.
 */
export type RevealState =
  | { phase: "form" }
  | { phase: "creating" }
  | { phase: "revealed"; keyId: string; secret: string; name: string; copied: boolean }
  | { phase: "closed" };

export type RevealEvent =
  | { type: "submit" }
  | { type: "created"; keyId: string; secret: string; name: string }
  | { type: "failed" }
  | { type: "copied" }
  | { type: "done" };

export const INITIAL_REVEAL: RevealState = { phase: "form" };

export function revealReducer(state: RevealState, event: RevealEvent): RevealState {
  switch (event.type) {
    case "submit":
      return state.phase === "form" ? { phase: "creating" } : state; // a second submit while creating is ignored
    case "created":
      return state.phase === "creating" ? { phase: "revealed", keyId: event.keyId, secret: event.secret, name: event.name, copied: false } : state;
    case "failed":
      return state.phase === "creating" ? { phase: "form" } : state;
    case "copied":
      return state.phase === "revealed" ? { ...state, copied: true } : state;
    case "done":
      return state.phase === "revealed" || state.phase === "form" ? { phase: "closed" } : state;
  }
}

/** Closing a revealed key before copying it loses it: the UI asks first. */
export const needsCloseConfirm = (state: RevealState): boolean => state.phase === "revealed" && !state.copied;
