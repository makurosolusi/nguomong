import { zodResolver } from "@hookform/resolvers/zod";
import { ImageUp, Trash2 } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useRevalidator } from "react-router";
import { toast } from "sonner";
import type { SessionUser } from "../../../shared/session.schema";
import { Segmented } from "../../components/form-controls";
import { Avatar, AvatarFallback, AvatarImage, Button, Input, RhfField, Select } from "../../components/ui";
import { isLocale, LOCALES, setLocale, type Locale } from "../../i18n";
import { useTheme, type ThemePref } from "../../lib/use-theme";
import { authClient, callAuth, refreshSession } from "../auth/auth.client";
import { authErrorMessage } from "../auth/auth.errors";
import { useAuthT } from "../auth/use-auth-t";
import { AVATAR_MAX_FILE_BYTES, fileToAvatarDataUrl } from "./avatar.logic";
import { profileSchema, type ProfileValues } from "./profile.schema";
import "./profile.strings";

const LOCALE_NAMES: Record<Locale, string> = { en: "English", id: "Bahasa Indonesia" };

/** Name, picture, language and theme. Language and theme preview instantly and are saved to the account with the form. */
export function ProfileTab({ user }: { user: SessionUser }) {
  const { t } = useTranslation("profile");
  const tr = useAuthT();
  const theme = useTheme();
  const revalidator = useRevalidator();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const schema = useMemo(() => profileSchema(tr), [tr]);
  const initialLocale = isLocale(user.locale) ? user.locale : "en";
  const form = useForm<ProfileValues>({
    resolver: zodResolver(schema),
    defaultValues: { name: user.name, image: user.image ?? "", locale: initialLocale, theme: user.theme ?? theme.pref },
  });
  const { isSubmitting, isDirty } = form.formState;
  const [name, image] = useWatch({ control: form.control, name: ["name", "image"] });

  const submit = form.handleSubmit(async (values) => {
    const res = await callAuth(() => authClient.updateUser({ name: values.name, image: values.image || null, locale: values.locale, theme: values.theme }));
    if (!res.ok) return toast.error(authErrorMessage(res.failure, tr));
    await refreshSession();
    await revalidator.revalidate();
    form.reset(values);
    toast.success(t("profile.saved"));
  });

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setUploadError(null);
    if (file.size > AVATAR_MAX_FILE_BYTES) return setUploadError(t("profile.uploadTooBig"));
    setUploading(true);
    try {
      form.setValue("image", await fileToAvatarDataUrl(file), { shouldDirty: true, shouldValidate: true });
    } catch {
      setUploadError(t("profile.uploadFailed"));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const themeOptions: { value: ThemePref; label: string }[] = [
    { value: "light", label: t("profile.themeLight") },
    { value: "dark", label: t("profile.themeDark") },
    { value: "system", label: t("profile.themeSystem") },
  ];

  return (
    <form onSubmit={(e) => void submit(e)} noValidate className="grid gap-6">
      <header>
        <h2 className="font-display text-lg font-semibold">{t("profile.title")}</h2>
        <p className="text-sm text-muted">{t("profile.description")}</p>
      </header>

      <div className="flex flex-wrap items-center gap-4">
        <Avatar className="size-20">
          {image && <AvatarImage src={image} alt="" />}
          <AvatarFallback>{(name || user.name).slice(0, 2).toUpperCase()}</AvatarFallback>
        </Avatar>
        <div className="grid gap-2">
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" loading={uploading} onClick={() => fileRef.current?.click()}>
              <ImageUp className="size-4" aria-hidden="true" />
              {uploading ? t("profile.uploading") : t("profile.upload")}
            </Button>
            {image && (
              <Button variant="ghost" size="sm" onClick={() => form.setValue("image", "", { shouldDirty: true, shouldValidate: true })}>
                <Trash2 className="size-4" aria-hidden="true" />
                {t("profile.remove")}
              </Button>
            )}
          </div>
          <input ref={fileRef} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-label={t("profile.upload")} onChange={(e) => void pick(e.target.files?.[0])} />
          {uploadError && (
            <p role="alert" className="text-xs font-medium text-danger">
              {uploadError}
            </p>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <RhfField control={form.control} name="name" label={t("profile.name")} required>
          {(c, field) => <Input {...c} {...field} autoComplete="name" />}
        </RhfField>
        <div className="grid gap-1.5">
          <label htmlFor="profile-email" className="text-sm font-medium">
            {t("profile.email")}
          </label>
          <Input id="profile-email" value={user.email} readOnly aria-describedby="profile-email-hint" className="text-muted" />
          <p id="profile-email-hint" className="text-xs text-muted">
            {t("profile.emailHint")}
          </p>
        </div>
        <RhfField control={form.control} name="image" label={t("profile.avatarUrl")} description={t("profile.avatarUrlHint")} className="sm:col-span-2">
          {(c, field) => <Input {...c} {...field} type="url" inputMode="url" placeholder="https://" spellCheck={false} value={field.value.startsWith("data:") ? "" : field.value} />}
        </RhfField>
        <RhfField control={form.control} name="locale" label={t("profile.language")}>
          {(c, field) => (
            <Select
              {...c}
              value={field.value}
              onValueChange={(v) => {
                if (!isLocale(v)) return;
                field.onChange(v);
                setLocale(v);
              }}
              options={LOCALES.map((l) => ({ value: l, label: LOCALE_NAMES[l] }))}
            />
          )}
        </RhfField>
        <RhfField control={form.control} name="theme" label={t("profile.theme")}>
          {(c, field) => (
            <div id={c.id} aria-describedby={c["aria-describedby"]}>
              <Segmented
                name="theme"
                label={t("profile.theme")}
                value={field.value}
                options={themeOptions}
                onChange={(v) => {
                  field.onChange(v);
                  theme.setPref(v);
                }}
              />
            </div>
          )}
        </RhfField>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="gradient" loading={isSubmitting} disabled={!isDirty}>
          {t("profile.save")}
        </Button>
        {isDirty && (
          <p className="text-xs text-muted" aria-live="polite">
            {t("profile.unsaved")}
          </p>
        )}
      </div>
    </form>
  );
}
