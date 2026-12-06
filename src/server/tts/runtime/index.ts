import { dlopen } from "bun:ffi";
import { join } from "node:path";

/** File name of the ONNX Runtime shared lib shipped in onnxruntime-node for a platform (null = none known). */
export function runtimeLibName(platform: string = process.platform): string | null {
  if (platform === "darwin") return "libonnxruntime.1.dylib";
  if (platform === "linux") return "libonnxruntime.so.1";
  if (platform === "win32") return "onnxruntime.dll"; // LoadLibrary reuses an already-loaded module of the same name, like dyld/ld.so
  return null;
}

let preloaded = false;

/**
 * Ensure the ONNX Runtime native lib is loadable, then return the onnxruntime-node module.
 *
 * Why preload: a compiled binary extracts the embedded .node addon to $TMPDIR, where its
 * `@rpath/libonnxruntime.1.dylib` (or DT_NEEDED `libonnxruntime.so.1`) cannot be resolved.
 * dlopen-ing the lib by absolute path first makes dyld/ld.so reuse the already-loaded image
 * (matched by install name / soname) when the addon asks for it. From source the addon sits
 * next to its lib, so `runtimeDir` is optional there.
 */
export async function loadOrt(opts: { runtimeDir?: string }): Promise<typeof import("onnxruntime-node")> {
  const name = runtimeLibName();
  if (opts.runtimeDir && name && !preloaded) {
    const path = join(opts.runtimeDir, name);
    try {
      dlopen(path, { OrtGetApiBase: { args: [], returns: "ptr" } }); // bun:ffi needs >=1 symbol; handle intentionally never closed: the lib must stay resident
    } catch (cause) {
      throw new Error(`loadOrt: cannot preload ONNX Runtime lib at ${path}`, { cause });
    }
    preloaded = true;
  }
  return import("onnxruntime-node");
}
