import { z } from "zod";
import { APPROVAL_STATUSES } from "./approval";
import { ROLES } from "./roles";

/** Lifecycle of the instance owner claim (PLAN/phase-2-design.md §1, "Claim state machine"). */
export const INSTANCE_STATES = ["unclaimed", "claiming", "claimed"] as const;
export const InstanceStateSchema = z.enum(INSTANCE_STATES);
export type InstanceState = z.infer<typeof InstanceStateSchema>;

export const THEMES = ["light", "dark", "system"] as const;

/** The signed-in user as the client sees it. */
export const SessionUserSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  image: z.string().nullable().optional(),
  role: z.enum(ROLES),
  approvalStatus: z.enum(APPROVAL_STATUSES),
  locale: z.string().nullable().optional(),
  theme: z.enum(THEMES).nullable().optional(),
});
export type SessionUser = z.infer<typeof SessionUserSchema>;

/** `GET /api/session` (public): drives every client route loader. `user` is null when signed out. */
export const SessionSchema = z.object({
  instance: InstanceStateSchema,
  user: SessionUserSchema.nullable(),
  /** Id of the super_admin who is impersonating `user`, else null. */
  impersonatedBy: z.string().nullable(),
});
export type Session = z.infer<typeof SessionSchema>;
