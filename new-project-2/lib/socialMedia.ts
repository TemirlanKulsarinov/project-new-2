import type { FileAttachment } from "@/lib/mediaStore";

export async function uploadSocialFiles(files: File[]): Promise<FileAttachment[]> {
  const uploaded: FileAttachment[] = [];
  for (const file of files) {
    const body = new FormData();
    body.set("file", file);
    const response = await fetch("/api/social/media", { method:"POST", body });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.error ?? "Не удалось загрузить вложение.");
    }
    uploaded.push(await response.json());
  }
  return uploaded;
}

export const socialMediaUrl = (id: string) => `/api/social/media/${encodeURIComponent(id)}`;
