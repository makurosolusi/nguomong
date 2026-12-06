/** Subset of better-auth's hook context the claim logic needs; kept free of better-auth types so setup/** can implement the port alone. */
export interface HookContext {
  request?: Request;
  path?: string;
}

/** The user row better-auth is about to create or has created. */
export interface HookUser {
  id?: string;
  email: string;
  emailVerified?: boolean;
  [key: string]: unknown;
}

/** Seam between auth and the instance-claim logic (setup/**). Auth calls it; T10 implements it. */
export interface ClaimPort {
  /** While unclaimed: a Response blocks the auth request (only eligible social sign-in/callback may pass). Undefined lets it through. */
  allowAuthRequest(req: Request): Promise<Response | undefined>;
  /** Runs `fn` (the auth handler) inside the claim AsyncLocalStorage context of this request. */
  runInClaimContext<T>(req: Request, fn: () => Promise<T>): Promise<T>;
  /** Decides the new user's role (`super_admin` for the claimer, `user` otherwise) or throws to refuse creation. */
  beforeUserCreate(user: HookUser, ctx: HookContext | null): Promise<{ role: string }>;
  /** Runs after the user row exists (finishes the claim, cleans up the setup token). */
  afterUserCreate(user: HookUser, ctx: HookContext | null): Promise<void>;
}

/** Instance counted as claimed: nothing is gated and every new user is a plain `user`. Used until the real port is wired. */
export const noClaimPort: ClaimPort = {
  allowAuthRequest: async () => undefined,
  runInClaimContext: (_req, fn) => fn(),
  beforeUserCreate: async () => ({ role: "user" }),
  afterUserCreate: async () => undefined,
};
