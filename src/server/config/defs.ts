import { AUTH_DEFS } from "./defs.auth";
import { CORE_DEFS } from "./defs.core";
import { TTS_DEFS } from "./defs.tts";
import type { ConfigDef } from "./schema";

/** The single source of truth. CLI help, `env list`, `env example`, `--docs` and loadConfig are all generated from this. */
export const CONFIG_DEFS: ConfigDef[] = [...CORE_DEFS, ...TTS_DEFS, ...AUTH_DEFS];
