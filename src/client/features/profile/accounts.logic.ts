export interface LinkedAccount {
  /** better-auth's own row id (what `unlink-account` takes), not the provider's account id. */
  id: string;
  providerId: string;
}

/** An account may be unlinked only while another sign-in method remains (the server enforces the same rule). */
export function canUnlink(accounts: readonly LinkedAccount[], providerId: string): boolean {
  return accounts.some((a) => a.providerId === providerId) && accounts.length > 1;
}
