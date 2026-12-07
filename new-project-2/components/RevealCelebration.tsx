"use client";

import { useContext, useEffect, useRef, type CSSProperties } from "react";
import Link from "next/link";
import { AppContext } from "@/context/AppContext";
import Avatar from "@/components/Avatar";

const sparks = [
  [-118, -79], [-84, 50], [-40, -110], [39, -94], [108, -64],
  [85, 43], [129, 8], [-125, 7], [-39, 94], [42, 89],
];

export default function RevealCelebration() {
  const { revealedPost, dismissReveal } = useContext(AppContext);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (revealedPost && element && !element.open) element.showModal();
  }, [revealedPost]);

  if (!revealedPost) return null;
  const { author } = revealedPost;
  const initials = `${author.firstName.slice(0, 1)}${author.lastName.slice(0, 1)}`.toUpperCase();

  return (
    <dialog ref={dialog} aria-labelledby="reveal-title" onClose={dismissReveal}
      className="reveal-dialog m-auto overflow-hidden rounded-3xl border border-amber-300/60 text-center text-white">
      <div className="reveal-stage relative isolate px-6 pb-7 pt-10">
        <div aria-hidden="true" className="reveal-rays" />
        <div aria-hidden="true" className="reveal-sparks">
          {sparks.map(([x, y], index) => (
            <i key={index} style={{ "--spark-x": `${x}px`, "--spark-y": `${y}px`, "--spark-delay": `${index * 24}ms` } as CSSProperties} />
          ))}
        </div>
        <div className="reveal-medallion mx-auto flex h-28 w-28 items-center justify-center rounded-full">
          <Avatar src={author.image} alt={`Аватар @${author.username}`} initials={initials} sizeClass="h-24 w-24" />
        </div>
        <div className="reveal-content mt-7">
          <h2 id="reveal-title" className="text-3xl font-black tracking-tight text-amber-100">Автор раскрыт</h2>
          <p className="mt-2 break-words text-xl font-bold">@{author.username}</p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <button type="button" onClick={() => dialog.current?.close()}
              className="rounded-full border border-white/25 px-5 py-2 text-sm font-bold hover:bg-white/10">
              Продолжить
            </button>
            <Link href={`/u/${author.username}`} onClick={() => dialog.current?.close()}
              className="rounded-full bg-amber-200 px-5 py-2 text-sm font-bold text-amber-950 hover:bg-amber-100">
              Открыть профиль
            </Link>
          </div>
        </div>
      </div>
    </dialog>
  );
}
