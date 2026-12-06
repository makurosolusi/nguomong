import { Toaster as Sonner } from "sonner";
import { useTheme } from "../lib/use-theme";

/** Mount once near the root; call `toast.*` from "sonner" anywhere. Follows the app theme and project tokens. */
export function Toaster() {
  const { resolved } = useTheme();
  return (
    <Sonner
      theme={resolved}
      position="bottom-right"
      closeButton
      toastOptions={{
        classNames: {
          toast: "!rounded-xl !border !border-line !bg-surface !text-fg !shadow-2xl",
          description: "!text-muted",
          actionButton: "!bg-[image:var(--grad)] !text-[color:var(--grad-ink)]",
          closeButton: "!border-line !bg-surface-2 !text-fg",
        },
      }}
    />
  );
}
