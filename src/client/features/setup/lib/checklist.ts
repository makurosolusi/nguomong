export const CHECKLIST_ITEMS = [
  { id: "smtp", href: "/dev/settings" },
  { id: "admins", href: "/dev/users" },
  { id: "settings", href: "/dev/settings" },
  { id: "playground", href: "/playground" },
] as const;

export type ChecklistId = (typeof CHECKLIST_ITEMS)[number]["id"];

export const CHECKLIST_STORAGE_KEY = "nguomong.welcome";

export interface ChecklistState {
  done: ChecklistId[];
  dismissed: boolean;
}

/** Reads saved progress; anything unreadable or unknown is dropped, so a bad value never breaks the page. */
export function parseChecklist(raw: string | null): ChecklistState {
  const empty: ChecklistState = { done: [], dismissed: false };
  if (!raw) return empty;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null) return empty;
    const { done, dismissed } = value as { done?: unknown; dismissed?: unknown };
    return {
      done: Array.isArray(done) ? CHECKLIST_ITEMS.map((i) => i.id).filter((id) => done.includes(id)) : [],
      dismissed: dismissed === true,
    };
  } catch {
    return empty; // corrupt JSON in localStorage: start over
  }
}

export function toggleDone(state: ChecklistState, id: ChecklistId): ChecklistState {
  const done = state.done.includes(id) ? state.done.filter((d) => d !== id) : [...state.done, id];
  return { ...state, done };
}
