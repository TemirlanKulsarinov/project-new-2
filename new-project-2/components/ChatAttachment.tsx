"use client";

import { useEffect, useState } from "react";
import { loadMediaFile, type FileAttachment } from "@/lib/mediaStore";

export default function ChatAttachment({ file }: { file: FileAttachment }) {
  const [source, setSource] = useState<string | null>();
  const { id, name, mimeType } = file;

  useEffect(() => {
    let active = true;
    let url: string | undefined;
    loadMediaFile(id).then((blob) => {
      if (!active) return;
      url = blob ? URL.createObjectURL(blob) : undefined;
      setSource(url ?? null);
    }).catch(() => { if (active) setSource(null); });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id]);

  if (!source) {
    return <span className="block break-all text-xs">{source === null ? `Не удалось открыть «${name}»` : "Загружаем файл…"}</span>;
  }
  const photo = /^image\/(avif|gif|jpeg|png|webp)$/i.test(mimeType);
  return (
    <a href={source} download={name} className="block break-all text-xs underline" aria-label={`Скачать ${name}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {photo && <img src={source} alt={name} loading="lazy" className="mb-1 max-h-64 max-w-full rounded-lg object-contain" />}
      {name}
    </a>
  );
}
