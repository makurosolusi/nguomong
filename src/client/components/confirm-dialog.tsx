import { useState, type ReactNode } from "react";
import { Button } from "./ui/button";
import { Input, Label } from "./ui/field";
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from "./ui/overlays";
import { useUiT } from "./ui/ui.strings";

/** The confirm button is live only when the typed text matches exactly (if required) and nothing is in flight. */
export function canConfirm(typed: string, expected: string | undefined, pending: boolean): boolean {
  if (pending) return false;
  return expected === undefined || typed === expected;
}

interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  /** Red confirm button for destructive actions. */
  destructive?: boolean;
  /** When set, the user must type this exact text (e.g. a user's email) before confirming. */
  typedConfirmation?: string;
  /** Runs on confirm; the dialog stays open and shows the error if it rejects. */
  onConfirm: () => void | Promise<void>;
}

/** Confirmation modal with an optional type-to-confirm guard; blocks double submit while `onConfirm` runs. */
export function ConfirmDialog({ open, onOpenChange, title, description, confirmLabel, cancelLabel, destructive, typedConfirmation, onConfirm }: ConfirmDialogProps) {
  const tr = useUiT();
  const [typed, setTyped] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const change = (next: boolean) => {
    if (pending) return;
    if (!next) {
      setTyped("");
      setError(null);
    }
    onOpenChange(next);
  };

  const run = async () => {
    setPending(true);
    setError(null);
    try {
      await onConfirm();
      setTyped("");
      onOpenChange(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setPending(false);
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={change}>
      <AlertDialogContent>
        <div className="grid gap-2">
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div>{description}</div>
          </AlertDialogDescription>
        </div>
        {typedConfirmation !== undefined && (
          <div className="grid gap-1.5">
            <Label htmlFor="confirm-typed">{tr("typeToConfirm", { text: typedConfirmation })}</Label>
            <Input id="confirm-typed" value={typed} autoComplete="off" spellCheck={false} onChange={(e) => setTyped(e.target.value)} className="font-mono" />
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm font-medium text-destructive">
            {error}
          </p>
        )}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" disabled={pending} onClick={() => change(false)}>
            {cancelLabel ?? tr("cancel")}
          </Button>
          <Button variant={destructive ? "destructive" : "gradient"} loading={pending} disabled={!canConfirm(typed, typedConfirmation, pending)} onClick={() => void run()}>
            {confirmLabel}
          </Button>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
