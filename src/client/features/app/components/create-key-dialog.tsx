import { useReducer, useState } from "react";
import { useTranslation } from "react-i18next";
import { ConfirmDialog } from "../../../components/confirm-dialog";
import { Button, Dialog, DialogContent, DialogDescription, DialogTitle, FormField, Input, Select } from "../../../components/ui";
import { useCreateKey } from "../lib/app-queries";
import { INITIAL_REVEAL, needsCloseConfirm, revealReducer } from "../lib/key-reveal.logic";
import { EXPIRY_DAYS, type ExpiryDays } from "../lib/keys-api";
import { KeyReveal } from "./key-reveal";

export const MAX_KEY_NAME = 64;
const EXPIRY_IDS = ["never", "d30", "d90", "d365"] as const;
const toDays = (v: string): ExpiryDays => EXPIRY_DAYS[EXPIRY_IDS.indexOf(v as (typeof EXPIRY_IDS)[number])] ?? null;

/** Mount only while open: unmounting is what drops the plaintext key from memory. */
export function CreateKeyDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation("app");
  const create = useCreateKey();
  const [state, dispatch] = useReducer(revealReducer, INITIAL_REVEAL);
  const [name, setName] = useState("");
  const [expiry, setExpiry] = useState<string>("never");
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);

  const trimmed = name.trim();
  const nameError = !trimmed ? t("create.nameRequired") : trimmed.length > MAX_KEY_NAME ? t("create.nameTooLong", { max: MAX_KEY_NAME }) : undefined;
  const revealed = state.phase === "revealed";

  const requestClose = () => {
    if (state.phase === "creating") return;
    if (needsCloseConfirm(state)) return void setConfirmClose(true);
    onClose();
  };

  const submit = async () => {
    setTouched(true);
    if (nameError || state.phase !== "form") return;
    dispatch({ type: "submit" });
    setError(null);
    try {
      const k = await create.mutateAsync({ name: trimmed, expiryDays: toDays(expiry) });
      dispatch({ type: "created", keyId: k.id, secret: k.key, name: trimmed });
    } catch (e) {
      dispatch({ type: "failed" });
      setError(`${t("create.failed")} ${e instanceof Error ? e.message : ""}`.trim());
    }
  };

  return (
    <>
      <Dialog open onOpenChange={(o) => !o && requestClose()}>
        <DialogContent
          className={revealed ? "max-w-2xl" : undefined}
          onInteractOutside={(e) => revealed && e.preventDefault()}
          onEscapeKeyDown={(e) => {
            if (state.phase === "creating") e.preventDefault();
          }}
        >
          {state.phase === "revealed" ? (
            <KeyReveal name={state.name} secret={state.secret} onCopied={() => dispatch({ type: "copied" })} onDone={requestClose} />
          ) : (
            <form
              className="grid gap-4"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                void submit();
              }}
            >
              <div className="grid gap-1">
                <DialogTitle>{t("create.title")}</DialogTitle>
                <DialogDescription>{t("create.description")}</DialogDescription>
              </div>
              <FormField label={t("create.name")} required error={touched ? nameError : undefined}>
                {(w) => <Input {...w} value={name} autoFocus autoComplete="off" placeholder={t("create.namePlaceholder")} maxLength={MAX_KEY_NAME * 2} onChange={(e) => setName(e.target.value)} />}
              </FormField>
              <FormField label={t("create.expiry")} description={t("create.expiryHint")}>
                {(w) => <Select {...w} value={expiry} onValueChange={setExpiry} options={EXPIRY_IDS.map((id) => ({ value: id, label: t(`create.expiryOptions.${id}`) }))} />}
              </FormField>
              {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button variant="outline" onClick={requestClose} disabled={state.phase === "creating"}>{t("cancel", { ns: "ui" })}</Button>
                <Button type="submit" variant="gradient" loading={state.phase === "creating"}>{t("create.submit")}</Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={confirmClose}
        onOpenChange={setConfirmClose}
        title={t("reveal.confirmTitle")}
        description={t("reveal.confirmBody")}
        cancelLabel={t("reveal.confirmStay")}
        confirmLabel={t("reveal.confirmClose")}
        destructive
        onConfirm={onClose}
      />
    </>
  );
}
