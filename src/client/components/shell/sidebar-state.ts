import { useCallback, useState } from "react";

export const SIDEBAR_STORAGE_KEY = "nguomong.sidebar";

type KeyValueStorage = Pick<Storage, "getItem" | "setItem">;

/** Reads the persisted collapsed flag; blocked storage (private mode) means "expanded". */
export function readCollapsed(storage: KeyValueStorage | null): boolean {
  try {
    return storage?.getItem(SIDEBAR_STORAGE_KEY) === "collapsed";
  } catch {
    return false; // storage blocked: the sidebar just will not remember
  }
}

export function writeCollapsed(storage: KeyValueStorage | null, collapsed: boolean): void {
  try {
    storage?.setItem(SIDEBAR_STORAGE_KEY, collapsed ? "collapsed" : "expanded");
  } catch {
    // storage blocked or full: collapsing still works for this visit
  }
}

const browserStorage = (): Storage | null => (typeof localStorage === "undefined" ? null : localStorage);

/** Collapsed state of the desktop sidebar, remembered across visits. */
export function useSidebarCollapsed(): [boolean, () => void] {
  const [collapsed, setCollapsed] = useState(() => readCollapsed(browserStorage()));
  const toggle = useCallback(() => {
    const next = !readCollapsed(browserStorage());
    writeCollapsed(browserStorage(), next);
    setCollapsed(next);
  }, []);
  return [collapsed, toggle];
}
