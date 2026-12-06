import { RadioGroup } from "radix-ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { BanBody } from "../../../../shared/admin.schema";
import { Button, Dialog, DialogContent, DialogDescription, DialogTitle, FormField, Label, Textarea } from "../../../components/ui";
import { BAN_PRESETS, banBody, DEFAULT_BAN_PRESET, type BanPresetId } from "../lib/ban";

const REASON_MAX = 500;

interface BanDialogProps {
  /** The user being banned; null closes the dialog. */
  name: string | null;
  onClose: () => void;
  onConfirm: (body: BanBody) => Promise<void>;
}

/** Ban form: duration presets plus an optional reason. Stays open with the error if the call fails. */
export function BanDialog({ name, onClose, onConfirm }: BanDialogProps) {
  const { t } = useTranslation("admin");
  const [preset, setPreset] = useState<BanPresetId>(DEFAULT_BAN_PRESET);
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    if (pending) return;
    setError(null);
    setReason("");
    setPreset(DEFAULT_BAN_PRESET);
    onClose();
  };
  const submit = async () => {
    setPending(true);
    setError(null);
    try {
      await onConfirm(banBody(preset, reason));
      setPending(false);
      close();
    } catch (e) {
      setPending(false);
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <Dialog open={name !== null} onOpenChange={(open) => !open && close()}>
      <DialogContent>
        <div className="grid gap-2">
          <DialogTitle>{t("users.ban.title", { name })}</DialogTitle>
          <DialogDescription>{t("users.ban.description")}</DialogDescription>
        </div>
        <div className="grid gap-1.5">
          <Label id="ban-duration">{t("users.ban.duration")}</Label>
          <RadioGroup.Root aria-labelledby="ban-duration" value={preset} onValueChange={(v) => setPreset(v as BanPresetId)} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {BAN_PRESETS.map((p) => (
              <RadioGroup.Item
                key={p.id}
                value={p.id}
                className="rounded-xl border border-border bg-secondary/60 px-3 py-2 text-sm font-medium text-muted-foreground transition-[background,border-color,color] duration-150 hover:border-primary/60 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring data-[state=checked]:border-primary data-[state=checked]:bg-primary/15 data-[state=checked]:text-foreground"
              >
                {t(`users.ban.presets.${p.id}`)}
              </RadioGroup.Item>
            ))}
          </RadioGroup.Root>
        </div>
        <FormField label={t("users.ban.reason")} description={t("users.ban.reasonHint")}>
          {(control) => <Textarea {...control} value={reason} maxLength={REASON_MAX} rows={3} onChange={(e) => setReason(e.target.value)} />}
        </FormField>
        {error && (
          <p role="alert" className="text-sm font-medium text-destructive">
            {error}
          </p>
        )}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" disabled={pending} onClick={close}>
            {t("common.back")}
          </Button>
          <Button variant="destructive" loading={pending} onClick={() => void submit()}>
            {t("users.ban.confirm")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
