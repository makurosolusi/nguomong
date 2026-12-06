import { AsyncLocalStorage } from "node:async_hooks";
import type { ClaimMethod } from "./instance.service";

/** What the user-create hooks know about the claim attempt they run inside of. Mutable: `before` records the lease for `after`. */
export interface ClaimStore {
  method: ClaimMethod;
  /** The request carries a live claim cookie (token mode). */
  cookieValid: boolean;
  ip?: string;
  ua?: string;
  /** Lease taken by `beforeUserCreate`, consumed by `afterUserCreate`. */
  leaseId?: string;
  /** Extra settings (env var name -> value) committed with the claim, on top of the saved wizard draft. */
  wizardSettings?: Record<string, string>;
}

const als = new AsyncLocalStorage<ClaimStore>();

export const runWithClaim = <T>(store: ClaimStore, fn: () => Promise<T>): Promise<T> => als.run(store, fn);
export const currentClaim = (): ClaimStore | undefined => als.getStore();
