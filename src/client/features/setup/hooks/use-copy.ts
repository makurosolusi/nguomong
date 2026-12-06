import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

const COPIED_MS = 2000;

/** Copies text to the clipboard and reports `copied` for two seconds; a failure becomes a friendly toast. */
export function useCopy() {
  const { t } = useTranslation("setup");
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = useCallback(
    async (text: string) => {
      try {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setCopied(false), COPIED_MS);
      } catch {
        // Clipboard access is denied on non-secure origins and in some embedded browsers; the user can still select the text.
        toast.error(t("common.copyFailed"));
      }
    },
    [t],
  );
  return { copied, copy };
}
