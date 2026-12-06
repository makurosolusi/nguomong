import { DEFAULT_SETTINGS } from "../../playground/lib/settings";
import { generateSnippet, type SnippetKind } from "../../playground/lib/snippets";

export const SNIPPET_KINDS: readonly SnippetKind[] = ["curl", "python", "javascript"];

export const SAMPLE_TEXT = "Hello from nguomong!";

/** The env-var references the playground generator emits when auth is required. */
const ENV_REFS = [/\$NGUOMONG_API_KEY/g, /process\.env\.NGUOMONG_API_KEY/g, /os\.environ\["NGUOMONG_API_KEY"\]/g];

/** Ready-to-run snippet with the real key inlined (the reveal screen is the only place a key is shown). */
export function snippetWithKey(kind: SnippetKind, origin: string, secret: string): string {
  const raw = generateSnippet(kind, { baseUrl: origin, text: SAMPLE_TEXT, settings: DEFAULT_SETTINGS, authRequired: true });
  const literal = kind === "curl" ? secret : JSON.stringify(secret);
  return ENV_REFS.reduce((out, re) => out.replace(re, () => literal), raw);
}
