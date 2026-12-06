import type { BanBody } from "../../../../shared/admin.schema";

/** Ban length choices in the dialog; `days: null` bans until an admin lifts it. */
export const BAN_PRESETS = [
  { id: "1d", days: 1 },
  { id: "7d", days: 7 },
  { id: "30d", days: 30 },
  { id: "forever", days: null },
] as const;
export type BanPresetId = (typeof BAN_PRESETS)[number]["id"];
export const DEFAULT_BAN_PRESET: BanPresetId = "7d";

/** Dialog choice -> request body: a blank reason is omitted and "forever" sends no `expiresInDays`. */
export function banBody(preset: BanPresetId, reason: string): BanBody {
  const body: BanBody = {};
  const text = reason.trim();
  if (text) body.reason = text;
  const days = BAN_PRESETS.find((p) => p.id === preset)?.days;
  if (days) body.expiresInDays = days;
  return body;
}
