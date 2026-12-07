"use client";

import { useContext } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AppContext } from "@/context/AppContext";

const actionStyle = "flex h-14 items-center gap-2 rounded-full px-4 text-sm font-bold shadow-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-violet-500 motion-safe:transition motion-safe:hover:-translate-y-0.5 sm:h-16 sm:px-5";

export default function QuickActions() {
  const { authStatus } = useContext(AppContext);
  const pathname = usePathname();
  if (authStatus !== "signed-in" || pathname === "/login" || pathname === "/register") return null;

  return (
    <nav aria-label="Быстрые действия" className="quick-actions">
      <Link href="/new" className={`${actionStyle} bg-violet-700 text-white shadow-violet-950/30 hover:bg-violet-800`}>
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M12 5v14M5 12h14" />
        </svg>
        Создать пост
      </Link>
    </nav>
  );
}
