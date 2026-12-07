"use client";

import { useState } from "react";

interface AvatarProps {
  src: string;
  alt?: string;
  /** Tailwind-классы размера, например "w-11 h-11" */
  sizeClass?: string;
  className?: string;
  initials?: string;
}

// Круглый аватар. Фон задан самой картинкой (параметр backgroundColor),
// а масштаб рисунка уменьшен (scale), поэтому ничего не обрезается.
export default function Avatar({ src, alt = "Аватар", sizeClass = "w-11 h-11", className = "", initials }: AvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  return (
    <div
      className={`${sizeClass} rounded-full overflow-hidden bg-gray-100 dark:bg-neutral-800 border border-gray-200 dark:border-neutral-700 flex-shrink-0 ${className}`}
    >
      {src && failedSrc !== src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} onError={() => setFailedSrc(src)} className="w-full h-full object-cover" draggable={false} />
      ) : (
        <span role="img" aria-label={alt} className="flex h-full w-full items-center justify-center bg-violet-100 font-black text-violet-800 dark:bg-violet-950 dark:text-violet-200">
          {initials ? <span className="text-3xl" aria-hidden="true">{initials}</span> : (
            <svg className="h-1/2 w-1/2" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <circle cx="12" cy="8" r="4" />
              <path d="M4 21a8 8 0 1 1 16 0Z" />
            </svg>
          )}
        </span>
      )}
    </div>
  );
}
