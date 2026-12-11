import { supabase } from "./supabase";

export const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED = ["image/jpeg", "image/png"];

export function validateImage(file: File): string | null {
  if (!ALLOWED.includes(file.type)) return "Use a JPG or PNG photo";
  if (file.size > 20 * 1024 * 1024) return "That photo is too large";
  return null;
}

/** Resizes to max 1600px and re-encodes as JPEG so uploads are small on weak connections. */
export async function compressImage(file: File, maxSide = 1600, quality = 0.75): Promise<Blob> {
  const bitmap = await loadBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  let q = quality;
  let blob = await toBlob(canvas, q);
  while (blob.size > MAX_BYTES && q > 0.35) {
    q -= 0.15;
    blob = await toBlob(canvas, q);
  }
  if (blob.size > MAX_BYTES) throw new Error("Photo is still larger than 5 MB after compression");
  return blob;
}

function toBlob(canvas: HTMLCanvasElement, q: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not process photo"))), "image/jpeg", q),
  );
}

async function loadBitmap(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if ("createImageBitmap" in window) {
    try {
      return await createImageBitmap(file);
    } catch {
      /* fall through */
    }
  }
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not read photo"));
    img.src = URL.createObjectURL(file);
  });
}

export type Bucket = "verification-docs" | "request-photos";

export async function uploadImage(bucket: Bucket, path: string, file: File): Promise<string> {
  const err = validateImage(file);
  if (err) throw new Error(err);
  const blob = await compressImage(file);
  const { error } = await supabase.storage.from(bucket).upload(path, blob, { contentType: "image/jpeg", upsert: false });
  if (error) throw new Error(error.message);
  return path;
}

/** Short-lived signed URL (5 minutes). Buckets are private, so this is the only way to view files. */
export async function signedUrl(bucket: Bucket, path: string, seconds = 300): Promise<string | null> {
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, seconds);
  if (error) return null;
  return data.signedUrl;
}

export function fileId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
