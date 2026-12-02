import { randomUUID } from "node:crypto";
import { getSupabase, evidenceBucket } from "./supabase.js";

const extensions: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif"
};

export async function uploadPhoto(
  agentId: string,
  sceneNumber: number,
  buffer: Buffer,
  mimeType: string
): Promise<string> {
  const extension = extensions[mimeType];

  if (!extension) {
    throw new Error("Formato de imagem invalido");
  }

  const path =
    `${agentId}/cena-${sceneNumber}/${randomUUID()}.${extension}`;

  const { error } = await getSupabase()
    .storage
    .from(evidenceBucket)
    .upload(path, buffer, {
      contentType: mimeType,
      upsert: false
    });

  if (error) throw new Error(error.message);

  return path;
}

export async function downloadPhoto(
  path: string
): Promise<Buffer> {
  const { data, error } = await getSupabase()
    .storage
    .from(evidenceBucket)
    .download(path);

  if (error || !data) {
    throw new Error(error?.message || "Foto nao encontrada");
  }

  return Buffer.from(await data.arrayBuffer());
}

export async function deletePhoto(
  path: string
): Promise<void> {
  const { error } = await getSupabase()
    .storage
    .from(evidenceBucket)
    .remove([path]);

  if (error) throw new Error(error.message);
}
