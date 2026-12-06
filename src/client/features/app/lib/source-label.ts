import type { TFunction } from "i18next";
import { parseSubject } from "./usage.logic";

/** (`tr` is bound to the "app" namespace.) Human label of a usage subject: the key's name, "Playground" for the session, or a generic server-key label. */
export function sourceLabel(subject: string, keyNames: ReadonlyMap<string, string>, tr: TFunction): string {
  const { kind, keyId } = parseSubject(subject);
  if (kind === "session") return tr("activity.session");
  if (kind === "key") return (keyId && keyNames.get(keyId)) || tr("activity.unknownKey");
  return tr("activity.otherSubject");
}
