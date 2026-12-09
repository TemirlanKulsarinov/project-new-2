"use client";
import React from "react";
import { socialMediaUrl } from "@/lib/socialMedia";
import type { PostMedia } from "@/lib/mediaStore";

export default function PostMediaGallery({ media }: { media: PostMedia[] }) {
  if (media.length === 0) return null;

  return (
    <div className="mt-4 grid gap-3" onClick={(event) => event.stopPropagation()}>
      {media.map((item) => {
        const src = socialMediaUrl(item.id);
        return (
          <figure key={item.id} className="overflow-hidden rounded-2xl border border-gray-200 bg-gray-50 dark:border-neutral-800 dark:bg-neutral-900">
            {item.kind === "image" ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={src} alt={item.name} className="max-h-[520px] w-full bg-black/5 object-contain dark:bg-black/20" />
            ) : item.kind === "video" ? (
              <video src={src} controls playsInline preload="metadata" className="max-h-[520px] w-full bg-black" aria-label={item.name} />
            ) : (
              <div className="p-4">
                <p className="mb-2 truncate text-sm font-semibold text-gray-700 dark:text-gray-200">{item.name}</p>
                <audio src={src} controls preload="metadata" className="w-full" aria-label={item.name} />
              </div>
            )}
          </figure>
        );
      })}
    </div>
  );
}
