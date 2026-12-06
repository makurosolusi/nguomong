/** `platform` (process.platform-process.arch) marks a runtime lib that only that platform needs. */
export interface AssetFile { path: string; releaseName: string; sha256: string; size: number; platform?: string }
export interface AssetManifest { id: string; releaseTag: string; files: AssetFile[] }
export type AssetState = "ready" | "missing" | "corrupt" | "downloading";
export interface AssetStatus { ready: boolean; files: { path: string; state: AssetState; bytesDone: number; size: number }[] }
export interface AssetProgress { path: string; bytesDone: number; size: number; bytesPerSec: number }
