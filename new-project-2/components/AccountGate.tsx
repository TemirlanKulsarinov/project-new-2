"use client";

import { useContext, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { AppContext } from "@/context/AppContext";
import { cardClass, primaryBtn } from "@/lib/ui";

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
  return (
    <section className={`${cardClass} space-y-4 p-6`}>
      <h1 className="text-2xl font-black">SecretSpace</h1>
      <p>Войдите, чтобы читать ленту и публиковать посты.</p>
      <div className="flex flex-wrap items-center gap-4">
        <Link href={`/login?next=${encodeURIComponent(pathname)}`} className={primaryBtn}>Войти</Link>
        <Link href="/register" className="font-semibold underline">Создать аккаунт</Link>
      </div>
    </section>
  );
}
