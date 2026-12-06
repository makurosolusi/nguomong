// Replaced at compile time by scripts/build.ts (Bun.build `define`); undefined when running from source.
declare const NGUOMONG_BUILD_COMMIT: string | undefined;
declare const NGUOMONG_BUILD_DATE: string | undefined;

/** Commit and date baked into a compiled binary; empty when running from source. */
export const BUILD_INFO: { commit?: string; date?: string } = {
  commit: typeof NGUOMONG_BUILD_COMMIT === "undefined" ? undefined : NGUOMONG_BUILD_COMMIT,
  date: typeof NGUOMONG_BUILD_DATE === "undefined" ? undefined : NGUOMONG_BUILD_DATE,
};
