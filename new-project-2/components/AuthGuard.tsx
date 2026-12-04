"use client";

import React, { useContext, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AppContext } from "@/context/AppContext";

const publicPaths = new Set(["/login", "/register"]);

export default function AuthGuard({ children }: { children: React.ReactNode }) {
  const { authStatus, authError, signOut } = useContext(AppContext);
  const pathname = usePathname();
  const router = useRouter();
  const isPublicPath = publicPaths.has(pathname);

  useEffect(() => {
    if (authStatus === "unauthenticated" && !isPublicPath) {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    }
  }, [authStatus, isPublicPath, pathname, router]);

  if (isPublicPath) return children;
  if (authStatus === "authenticated") return children;

  const message =
    authStatus === "unconfigured"
      ? "Backend не настроен. Скопируйте .env.example в .env.local и добавьте URL проекта Supabase и публичный ключ."
      : authStatus === "error"
        ? authError || "Не удалось загрузить профиль."
        : "Проверяем сессию…";

  return (
    <section className="mx-4 mt-6 rounded-2xl border border-gray-200 bg-white/90 p-6 text-center shadow-sm dark:border-neutral-800 dark:bg-neutral-950/90">
      <h1 className="text-xl font-black text-black dark:text-white">
        {authStatus === "loading" ? "Загрузка аккаунта" : "Требуется настройка аккаунта"}
      </h1>
      <p role={authStatus === "error" || authStatus === "unconfigured" ? "alert" : undefined} className="mt-2 text-sm text-gray-600 dark:text-neutral-300">
        {message}
      </p>
      {authStatus === "error" && (
        <button
          type="button"
          onClick={async () => {
            await signOut();
            router.replace("/login");
          }}
          className="mt-4 rounded-full bg-gray-900 px-4 py-2 text-sm font-bold text-white dark:bg-white dark:text-black"
        >
          Выйти и войти снова
        </button>
      )}
      {authStatus === "unauthenticated" && (
        <p className="mt-4 text-sm">
          <Link href="/login" className="font-bold text-purple-600 dark:text-purple-400">Перейти ко входу</Link>
        </p>
      )}
    </section>
  );
}
