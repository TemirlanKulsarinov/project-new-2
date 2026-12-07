"use client";

import { useContext, useState } from "react";
import Link from "next/link";
import Avatar from "@/components/Avatar";
import { AppContext, avatarFor } from "@/context/AppContext";

const rowClass = "flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-semibold hover:bg-gray-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-violet-500 dark:hover:bg-neutral-800";

export default function AccountSwitcher({ inMenu = false }: { inMenu?: boolean }) {
  const { savedAccounts } = useContext(AppContext);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const role = inMenu ? "menuitem" : undefined;

  async function switchAccount(username: string) {
    setPending(username);
    setError("");
    try {
      const response = await fetch("/api/account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "switch", username }),
      });
      if (response.ok) {
        // Перезагрузка пересоздаёт состояние приложения для нового аккаунта.
        window.location.assign(new URL(`/u/${encodeURIComponent(username)}`, window.location.origin).href);
        return;
      }
      const { error: message } = await response.json();
      setError(message ?? "Не удалось переключить аккаунт.");
    } catch {
      setError("Не удалось переключить аккаунт. Попробуйте ещё раз.");
    }
    setPending("");
  }

  return (
    <div className="border-t border-gray-100 dark:border-neutral-800" role={inMenu ? "group" : undefined} aria-label={inMenu ? "Аккаунты" : undefined}>
      {savedAccounts.map(({ username, firstName, lastName }) => (
        <button key={username} type="button" role={role} className={rowClass} disabled={!!pending}
          onClick={() => void switchAccount(username)}>
          <Avatar src={avatarFor(username)} sizeClass="w-8 h-8 shrink-0" />
          <span className="min-w-0">
            <span className="block truncate">{firstName} {lastName}</span>
            <span className="block truncate text-xs text-gray-500 dark:text-neutral-400">
              {pending === username ? "Переключаем…" : `@${username}`}
            </span>
          </span>
        </button>
      ))}
      {error && <p role="alert" className="px-4 py-2 text-sm text-red-600 dark:text-red-400">{error}</p>}
      <Link href="/login" role={role} className={rowClass}>Добавить аккаунт</Link>
    </div>
  );
}
