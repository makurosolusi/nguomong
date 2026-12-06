import manifestJson from "../../../assets/manifest.supertonic3-v1.json";
import type { AssetManifest } from "./types.ts";

export { AssetManager, type AssetManagerOptions } from "./manager.ts";
export type { AssetFile, AssetManifest, AssetProgress, AssetState, AssetStatus } from "./types.ts";

export { DEFAULT_ASSET_BASE_URL } from "./defaults.ts";
/** Manifest embedded at build time (static JSON import). */
export const ASSET_MANIFEST: AssetManifest = manifestJson;
