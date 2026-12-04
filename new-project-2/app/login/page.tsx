"use client";

import React, { useContext, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import BackBar from "@/components/BackBar";
import { AppContext } from "@/context/AppContext";
import { cardClass, inputClass, labelClass, primaryBtn } from "@/lib/ui";

export default function LoginPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { authStatus, signIn } = useContext(AppContext);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(searchParams.get("error") === "callback" ? "Не удалось подтвердить email. Попробуйте войти снова." : "");
  const [submitting, setSubmitting] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    const result = await signIn(email, password);
    setSubmitting(false);
    if (!result.ok) {
      setError(result.error ?? "Не удалось войти.");
      return;
    }
    const destination = searchParams.get("next");
    router.replace(destination?.startsWith("/") && !destination.startsWith("//") ? destination : "/");
  };

  return (
    <div className={cardClass}>
      <BackBar />
      <form onSubmit={submit} className="mx-auto flex max-w-lg flex-col gap-4 p-5">
        <div>
          <h1 className="text-2xl font-black text-black dark:text-white">Войти в SecretSpace</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-neutral-400">Войдите, чтобы продолжить.</p>
        </div>

        {authStatus === "unconfigured" && (
          <p role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            Supabase не настроен. Скопируйте .env.example в .env.local, укажите URL и публичный ключ проекта, затем перезапустите приложение.
          </p>
        )}

        <div>
          <label className={labelClass} htmlFor="login-email">Email</label>
          <input
            id="login-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="login-password">Пароль</label>
          <input
            id="login-password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className={inputClass}
          />
        </div>

        {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-800/60 dark:bg-red-900/20 dark:text-red-400">{error}</p>}

        <button type="submit" disabled={submitting || authStatus === "unconfigured"} className={primaryBtn}>
          {submitting ? "Входим…" : "Войти"}
        </button>
        <p className="text-center text-sm text-gray-600 dark:text-neutral-400">
          Нет аккаунта? <Link href="/register" className="font-bold text-purple-600 dark:text-purple-400">Зарегистрироваться</Link>
        </p>
      </form>
    </div>
  );
}
