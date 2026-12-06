import { useTranslation } from "react-i18next";
import type { Translate } from "./auth.schema";
import "./auth.strings";

/** Namespace-prefixed translator ("auth:key") for schemas and error mapping; i18next's typed `t` is narrower than a plain `(key, vars)` function. */
export function useAuthT(): Translate {
  const { t } = useTranslation();
  return t as unknown as Translate;
}
