import type { SessionUser } from "../../../shared/session.schema";

/** What the shell needs from the session. T9's route loader builds this from `GET /api/session`. */
export interface SessionProvider {
  user: SessionUser;
  /** Id of the super_admin impersonating `user`, else null. */
  impersonatedBy: string | null;
  signOut: () => void | Promise<void>;
  stopImpersonating: () => void | Promise<void>;
}
