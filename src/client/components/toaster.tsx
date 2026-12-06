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
          toast: "!rounded-xl !border !border-border !bg-card !text-foreground !shadow-2xl",
          description: "!text-muted-foreground",
          actionButton: "!bg-primary !text-primary-foreground",
          closeButton: "!border-border !bg-secondary !text-foreground",
        },
      }}
    />
  );
}
