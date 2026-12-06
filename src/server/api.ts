import type { createApp } from "./app";

/** Type of the HTTP app, imported (type-only) by the client's Eden Treaty client. */
export type Api = ReturnType<typeof createApp>;
