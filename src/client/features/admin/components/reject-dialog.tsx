import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { RejectBody } from "../../../../shared/admin.schema";
import { Button, Dialog, DialogContent, DialogDescription, DialogTitle, FormField, Textarea } from "../../../components/ui";

const REASON_MAX = 500;

interface RejectDialogProps {
  /** The account being rejected; null closes the dialog. */
  name: string | null;
  onClose: () => void;
  onConfirm: (body: RejectBody) => Promise<void>;
}

/** Reject form: an optional reason kept in the audit log. Stays open with the error if the call fails. */
export function RejectDialog({ name, onClose, onConfirm }: RejectDialogProps) {
  const { t } = useTranslation("admin");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    if (busy) return;
    setError(null);
    setReason("");
    onClose();
  };
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const text = reason.trim();
      await onConfirm(text ? { reason: text } : {});
      setBusy(false);
      close();
    } catch (e) {
      setBusy(false);
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <Dialog open={name !== null} onOpenChange={(open) => !open && close()}>
      <DialogContent>
        <div className="grid gap-2">
          <DialogTitle>{t("users.reject.title", { name })}</DialogTitle>
          <DialogDescription>{t("users.reject.description")}</DialogDescription>
        </div>
        <FormField label={t("users.reject.reason")} description={t("users.reject.reasonHint")}>
          {(control) => <Textarea {...control} value={reason} maxLength={REASON_MAX} rows={3} onChange={(e) => setReason(e.target.value)} />}
        </FormField>
        {error && (
          <p role="alert" className="text-sm font-medium text-destructive">
            {error}
          </p>
        )}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" disabled={busy} onClick={close}>
            {t("common.back")}
          </Button>
          <Button variant="destructive" loading={busy} onClick={() => void submit()}>
            {t("users.reject.confirm")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
