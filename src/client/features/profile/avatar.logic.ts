/** Longest side of a stored avatar; uploads are scaled down to this. */
export const AVATAR_MAX_SIDE = 192;
/** Largest file the picker accepts before scaling (the scaled result is far smaller). */
export const AVATAR_MAX_FILE_BYTES = 5 * 1024 * 1024;
/** Cap on the stored value (data URL or link); the image lives in the session payload, so keep it small. */
export const AVATAR_MAX_CHARS = 120_000;

const DATA_IMAGE = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/;

export type AvatarCheck = "ok" | "tooLong" | "invalid";

/** Accepts an empty value, an http(s) link, or a small base64 image data URL. */
export function checkAvatarValue(value: string): AvatarCheck {
  if (value === "") return "ok";
  if (value.length > AVATAR_MAX_CHARS) return "tooLong";
  if (DATA_IMAGE.test(value)) return "ok";
  try {
    const u = new URL(value);
    return u.protocol === "https:" || u.protocol === "http:" ? "ok" : "invalid";
  } catch {
    return "invalid";
  }
}

/** Dimensions that fit inside `max` x `max` keeping the aspect ratio; never upscales. */
export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Center-crops to a square of `AVATAR_MAX_SIDE` (or smaller) and returns a JPEG data URL. Rejects when the file is not a decodable image. */
export async function fileToAvatarDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  try {
    const side = Math.min(bitmap.width, bitmap.height);
    const { width: out } = fitWithin(side, side, AVATAR_MAX_SIDE);
    const canvas = document.createElement("canvas");
    canvas.width = out;
    canvas.height = out;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D is not available in this browser");
    ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, out, out);
    return canvas.toDataURL("image/jpeg", 0.85);
  } finally {
    bitmap.close();
  }
}
