import { Eye, EyeOff } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { CreateUserBodySchema, MIN_PASSWORD_LENGTH, type CreateUserBody } from "../../../../shared/admin.schema";
import { ROLES, type Role } from "../../../../shared/roles";
import { Button, Dialog, DialogContent, DialogDescription, DialogTitle, FormField, Input, PasswordStrength, Select } from "../../../components/ui";
import { canChooseRole } from "../lib/user-policy";

type FieldErrors = Partial<Record<"name" | "email" | "password", string>>;

interface CreateUserDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  actorRole: Role;
  onCreate: (body: CreateUserBody) => Promise<void>;
}

/** New-account form. The role picker exists only for a super_admin; everyone else always creates a `user`. */
export function CreateUserDialog({ open, onOpenChange, actorRole, onCreate }: CreateUserDialogProps) {
  const { t } = useTranslation("admin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("user");
  const [reveal, setReveal] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const reset = () => {
    setName("");
    setEmail("");
    setPassword("");
    setRole("user");
    setReveal(false);
    setErrors({});
    setServerError(null);
  };
  const change = (next: boolean) => {
    if (pending) return;
    if (!next) reset();
    onOpenChange(next);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = CreateUserBodySchema.safeParse({ name, email, password, role: canChooseRole(actorRole) ? role : "user" });
    if (!parsed.success) {
      const next: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === "name" || key === "email" || key === "password") next[key] ??= t(`users.create_.errors.${key}`, { min: MIN_PASSWORD_LENGTH });
      }
      setErrors(next);
      return;
    }
    setErrors({});
    setServerError(null);
    setPending(true);
    try {
      await onCreate(parsed.data);
      setPending(false);
      reset();
      onOpenChange(false);
    } catch (err) {
      setPending(false);
      setServerError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent>
        <div className="grid gap-2">
          <DialogTitle>{t("users.create_.title")}</DialogTitle>
          <DialogDescription>{t("users.create_.description")}</DialogDescription>
        </div>
        <form noValidate onSubmit={(e) => void submit(e)} className="grid gap-4">
          <FormField label={t("users.create_.name")} error={errors.name} required>
            {(c) => <Input {...c} value={name} autoComplete="off" onChange={(e) => setName(e.target.value)} />}
          </FormField>
          <FormField label={t("users.create_.email")} error={errors.email} required>
            {(c) => <Input {...c} type="email" value={email} autoComplete="off" spellCheck={false} onChange={(e) => setEmail(e.target.value)} />}
          </FormField>
          <FormField label={t("users.create_.password")} description={t("users.create_.passwordHint", { min: MIN_PASSWORD_LENGTH })} error={errors.password} required>
            {(c) => (
              <div className="relative">
                <Input {...c} type={reveal ? "text" : "password"} value={password} autoComplete="new-password" className="pr-11" onChange={(e) => setPassword(e.target.value)} />
                <button
                  type="button"
                  onClick={() => setReveal((r) => !r)}
                  aria-label={reveal ? t("users.create_.hide") : t("users.create_.show")}
                  aria-pressed={reveal}
                  className="absolute top-1/2 right-2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                >
                  {reveal ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
                </button>
              </div>
            )}
          </FormField>
          <PasswordStrength password={password} />
          {canChooseRole(actorRole) && (
            <FormField label={t("users.create_.role")} description={t("users.create_.roleHint")}>
              {(c) => <Select id={c.id} aria-describedby={c["aria-describedby"]} value={role} onValueChange={(v) => setRole(v as Role)} options={ROLES.map((r) => ({ value: r, label: t(`role.${r}`) }))} />}
            </FormField>
          )}
          {serverError && (
            <p role="alert" className="text-sm font-medium text-destructive">
              {serverError}
            </p>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" disabled={pending} onClick={() => change(false)}>
              {t("common.back")}
            </Button>
            <Button type="submit" variant="gradient" loading={pending}>
              {t("users.create_.submit")}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
