"use client";

import { useContext, type ReactNode } from "react";
import { redirect, usePathname } from "next/navigation";
import { AppContext } from "@/context/AppContext";
import { cardClass } from "@/lib/ui";

export default function AccountGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { ready, authStatus } = useContext(AppContext);
  if (pathname === "/login" || pathname === "/register") return children;
  if (authStatus === "signed-in" && ready) return children;
  if (authStatus === "loading" || (authStatus === "signed-in" && !ready)) {
    return <div role="status" className={`${cardClass} p-6`}>Загрузка аккаунта…</div>;
  }
  if (authStatus === "error") {
    return <div role="alert" className={`${cardClass} p-6`}>Не удалось проверить сессию. Обновите страницу.</div>;
  }
  redirect(pathname === "/" ? "/login" : `/login?next=${encodeURIComponent(pathname)}`);
}
