import { useEffect, useRef, useState } from "react";
import { errorKind, exchangeToken, type SetupErrorKind } from "../lib/api";
import { exchangeMagicLink } from "../lib/magic-link";
import { readMagicToken } from "../lib/token";

/** Exchanges `/setup?token=…` once on mount (the token leaves the URL first); `onExchanged` refreshes the setup state. */
export function useMagicLink(onExchanged: () => Promise<unknown>) {
  const [checking, setChecking] = useState(() => readMagicToken(location.search) !== null);
  const [error, setError] = useState<SetupErrorKind | null>(null);
  // A ref, not effect cleanup: React StrictMode runs effects twice and the second pass must not undo or repeat the first.
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void exchangeMagicLink({ location, history, exchange: exchangeToken }).then(async (result) => {
      if (result.status === "ok") await onExchanged(); // keep "checking" until the refreshed state shows the wizard
      if (result.status === "failed") setError(errorKind(result.error));
      setChecking(false);
    });
  }, [onExchanged]);

  return { checking, error };
}
