"use client";

import { useContext } from "react";
import Link from "next/link";
import { AppContext } from "@/context/AppContext";

const actionStyle = "flex h-14 items-center gap-2 rounded-full px-4 text-sm font-bold shadow-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-violet-500 motion-safe:transition motion-safe:hover:-translate-y-0.5 sm:h-16 sm:px-5";

export default function QuickActions() {
  const { authStatus } = useContext(AppContext);
  if (authStatus !== "signed-in") return null;

  return (
    <nav aria-label="Быстрые действия" className="quick-actions">
      <Link href="/messages" className={`${actionStyle} border border-violet-200 bg-white text-violet-950 dark:border-violet-700 dark:bg-neutral-900 dark:text-violet-100`}>
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 11.5a8.4 8.4 0 0 1-8.5 8.5 8.7 8.7 0 0 1-4-.9L3 21l1.9-5.5a8.4 8.4 0 0 1-.9-4A8.5 8.5 0 0 1 12.5 3h.5a8.4 8.4 0 0 1 8 8v.5Z" />
        </svg>
        Сообщения
      </Link>
      <Link href="/new" className={`${actionStyle} bg-violet-700 text-white shadow-violet-950/30 hover:bg-violet-800`}>
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M12 5v14M5 12h14" />
        </svg>
        Создать пост
      </Link>
    </nav>
  );
}
