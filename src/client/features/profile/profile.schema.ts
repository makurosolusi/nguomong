import { z } from "zod";
import { THEMES } from "../../../shared/session.schema";
import { LOCALES } from "../../i18n";
import { MAX_NAME_LENGTH, type Translate } from "../auth/auth.schema";
import { checkAvatarValue } from "./avatar.logic";

/** Profile tab form: display name, avatar (link or data URL), language and theme. */
export const profileSchema = (t: Translate) =>
  z.object({
    name: z.string().trim().min(1, t("auth:validation.nameRequired")).max(MAX_NAME_LENGTH, t("auth:validation.nameLong", { max: MAX_NAME_LENGTH })),
    image: z.string().trim().superRefine((v, ctx) => {
      const r = checkAvatarValue(v);
      if (r !== "ok") ctx.addIssue({ code: "custom", message: t(`profile:validation.avatar.${r}`) });
    }),
    locale: z.enum(LOCALES),
    theme: z.enum(THEMES),
  });
export type ProfileValues = z.infer<ReturnType<typeof profileSchema>>;
