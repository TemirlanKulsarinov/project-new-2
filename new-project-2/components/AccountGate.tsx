"use client";

import { useContext, useLayoutEffect, useRef, type ReactNode } from "react";
import Link from "next/link";
import { redirect, usePathname } from "next/navigation";
import { AppContext } from "@/context/AppContext";
import AccountDeletion from "@/components/AccountDeletion";
import { cardClass } from "@/lib/ui";

export default function AccountGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { ready, authStatus, socialStatus, socialError, enteringAfterAuth, finishAccountTransition } = useContext(AppContext);
  const isAccountForm = pathname === "/login" || pathname === "/register" || pathname === "/recover";
  const destination = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!enteringAfterAuth || isAccountForm || authStatus !== "signed-in" || !ready || socialStatus !== "ready") return;
    const element = destination.current;
    if (!element?.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      finishAccountTransition();
      return;
    }
    const animation = element.animate(
      [{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }],
      { duration: 360, easing: "cubic-bezier(.2, .75, .25, 1)" },
    );
    void animation.finished.then(finishAccountTransition, () => {});
    return () => animation.cancel();
  }, [authStatus, enteringAfterAuth, finishAccountTransition, isAccountForm, ready, socialStatus]);

  if (isAccountForm || (pathname === "/appeals" || pathname === "/reports") && authStatus === "signed-in") return children;
  if (authStatus === "signed-in" && ready && socialStatus === "ready") return <div ref={destination}>{children}</div>;
  if (authStatus === "loading" || (authStatus === "signed-in" && (!ready || socialStatus === "loading"))) {
    return <div role="status" className={`${cardClass} p-6`}>Загрузка аккаунта…</div>;
  }
  if (authStatus === "signed-in" && socialStatus === "error") {
    return <div role="alert" className={`${cardClass} p-6`}>{socialError || "Не удалось загрузить данные сайта. Обновите страницу."}
      {socialError && <Link href="/appeals" className="mt-3 block font-semibold underline">Посмотреть ограничение или подать апелляцию</Link>}
      {socialError && <AccountDeletion />}
    </div>;
  }
  if (authStatus === "error") {
    return <div role="alert" className={`${cardClass} p-6`}>Не удалось проверить сессию. Обновите страницу.</div>;
  }
  redirect(pathname === "/" ? "/login" : `/login?next=${encodeURIComponent(pathname)}`);
}
