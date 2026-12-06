/** Smallest token the server accepts (SetupTokenRequestSchema), counted after normalisation. */
export const MIN_TOKEN_LENGTH = 16;
const GROUP_SIZE = 4;
const TOKEN_PARAM = "token";

/** The plain token from whatever was pasted: a bare token, a grouped one (`ABCD-EF12-…`) or a whole claim link. */
export function normalizeToken(raw: string): string {
  const trimmed = raw.trim();
  const fromLink = /[?&#]token=([^&#\s]+)/i.exec(trimmed)?.[1];
  let candidate = fromLink ?? trimmed;
  if (fromLink) {
    try {
      candidate = decodeURIComponent(fromLink);
    } catch {
      // A malformed escape means the link was cut off; the raw text is the best guess and the server will reject it.
    }
  }
  return candidate.replace(/[\s-]+/g, "");
}

/** Display form of a token: groups of four joined by dashes, easy to compare with the banner. */
export function groupToken(raw: string): string {
  const plain = normalizeToken(raw);
  const groups = plain.match(new RegExp(`.{1,${GROUP_SIZE}}`, "g"));
  return groups ? groups.join("-") : "";
}

export function isCompleteToken(raw: string): boolean {
  return normalizeToken(raw).length >= MIN_TOKEN_LENGTH;
}

/** `?token=` of a claim link, or null when the URL carries none. */
export function readMagicToken(search: string): string | null {
  const value = new URLSearchParams(search).get(TOKEN_PARAM);
  return value && value.trim() ? value : null;
}

/** The same location without the token, so it never stays in history, bookmarks or referrers. */
export function withoutToken(loc: { pathname: string; search: string; hash: string }): string {
  const params = new URLSearchParams(loc.search);
  params.delete(TOKEN_PARAM);
  const query = params.toString();
  return `${loc.pathname}${query ? `?${query}` : ""}${loc.hash}`;
}
