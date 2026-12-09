"use client";

import type { FileAttachment } from "@/lib/mediaStore";
import { socialMediaUrl } from "@/lib/socialMedia";

export default function ChatAttachment({ file }: { file: FileAttachment }) {
  const { id, name, mimeType } = file;
  const source = socialMediaUrl(id);
  const photo = /^image\/(avif|gif|jpeg|png|webp)$/i.test(mimeType);
  return (
    <a href={source} download={name} className="block break-all text-xs underline" aria-label={`Скачать ${name}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {photo && <img src={source} alt={name} loading="lazy" className="mb-1 max-h-64 max-w-full rounded-lg object-contain" />}
      {name}
    </a>
  );
}
