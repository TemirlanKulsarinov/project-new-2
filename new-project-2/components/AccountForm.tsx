"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useContext, useRef, useState, type FormEvent } from "react";
import { AppContext } from "@/context/AppContext";
import { cardClass, ghostBtn, inputClass, labelClass, primaryBtn } from "@/lib/ui";

type PasswordStrength = {
  label: string;
  level: 1 | 2 | 3;
  barClass: string;
  textClass: string;
};

function getPasswordStrength(password: string): PasswordStrength | null {
  if (!password) return null;

  const characterGroups = [
    /\p{Ll}/u.test(password),
    /\p{Lu}/u.test(password),
    /\p{N}/u.test(password),
    /[^\p{L}\p{N}]/u.test(password),
  ].filter(Boolean).length;

  if (password.length >= 12 && characterGroups >= 3) {
    return {
      label: "Сильный",
      level: 3,
      barClass: "bg-emerald-500",
      textClass: "text-emerald-600 dark:text-emerald-400",
    };
  }
  if (password.length >= 8 && characterGroups >= 2) {
    return {
      label: "Средний",
      level: 2,
      barClass: "bg-amber-500",
      textClass: "text-amber-600 dark:text-amber-400",
    };
  }
  return {
    label: "Слабый",
    level: 1,
    barClass: "bg-red-500",
    textClass: "text-red-600 dark:text-red-400",
  };
}

export default function AccountForm({ registering = false }: { registering?: boolean }) {
  const router = useRouter();
  const { acceptAccount } = useContext(AppContext);
  const card = useRef<HTMLDivElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [password, setPassword] = useState("");
  const passwordStrength = registering ? getPasswordStrength(password) : null;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    const values = Object.fromEntries(new FormData(event.currentTarget));
    if (registering && values.password !== values.confirmPassword) {
      setError("Пароли не совпадают.");
      return;
    }
    delete values.confirmPassword;
    setPending(true);
    setError("");
    try {
      const next = new URLSearchParams(window.location.search).get("next");
      const destination = next && next.startsWith("/") && !next.startsWith("//")
        ? new URL(next, window.location.origin) : new URL("/", window.location.origin);
      const href = destination.origin === window.location.origin
        ? destination.pathname + destination.search + destination.hash : "/";
      const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
      router.prefetch(href);
      const response = await fetch("/api/account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...values, action: registering ? "register" : "login" }),
      });
      if (!response.ok) {
        const { error: message } = await response.json();
        setError(message ?? "Не удалось продолжить.");
        setPending(false);
        return;
      }
      const account = await response.json();
      if (!motion.matches && card.current?.animate) {
        const animation = card.current.animate(
          [{ opacity: 1 }, { opacity: 0.12 }],
          { duration: 180, easing: "ease-in", fill: "forwards" },
        );
        await animation.finished.catch(() => {});
      }
      acceptAccount(account);
      router.replace(href);
    } catch {
      setError("Сервер недоступен. Попробуйте ещё раз.");
      setPending(false);
    }
  };

  return (
    <div ref={card} className={cardClass}>
      <form onSubmit={submit} className="mx-auto flex max-w-md flex-col gap-4 p-6">
        <h1 className="text-2xl font-black">{registering ? "Создать аккаунт" : "Войти в SecretSpace"}</h1>
        {registering && (
          <>
            <label className={labelClass}>Имя пользователя
              <input className={inputClass} name="username" autoComplete="username" required minLength={3}
                maxLength={20} pattern="[a-zA-Z0-9_.]{3,20}" />
            </label>
            <label className={labelClass}>Имя
              <input className={inputClass} name="firstName" autoComplete="given-name" required maxLength={30} />
            </label>
            <label className={labelClass}>Фамилия
              <input className={inputClass} name="lastName" autoComplete="family-name" required maxLength={30} />
            </label>
          </>
        )}
        <label className={labelClass}>{registering ? "Email" : "Email или @логин"}
          <input className={inputClass} name={registering ? "email" : "identifier"} type={registering ? "email" : "text"} autoComplete={registering ? "email" : "username"} required maxLength={254} />
        </label>
        <div>
          <label className={labelClass} htmlFor="account-password">Пароль</label>
          <div className="relative">
            <input id="account-password" className={`${inputClass} pr-24`} name="password"
              type={!registering && showPassword ? "text" : "password"} required minLength={8} maxLength={128}
              autoComplete={registering ? "new-password" : "current-password"}
              onChange={(event) => {
                if (registering) setPassword(event.currentTarget.value);
              }} />
            {!registering && (
              <button type="button" className={`${ghostBtn} absolute right-1 top-1/2 -translate-y-1/2`}
                aria-pressed={showPassword} onClick={() => setShowPassword((visible) => !visible)}>
                {showPassword ? "Скрыть" : "Показать"}
              </button>
            )}
          </div>
          {registering && (
            <div className="mt-2 space-y-2">
              {passwordStrength && (
                <>
                  <div
                    role="meter"
                    aria-label="Надёжность пароля"
                    aria-valuemin={1}
                    aria-valuemax={3}
                    aria-valuenow={passwordStrength.level}
                    aria-valuetext={passwordStrength.label}
                    className="h-1.5 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-neutral-700"
                  >
                    <div
                      className={`h-full rounded-full transition-all duration-200 ${passwordStrength.barClass}`}
                      style={{ width: `${(passwordStrength.level / 3) * 100}%` }}
                    />
                  </div>
                  <p className={`text-xs font-semibold ${passwordStrength.textClass}`}>
                    Надёжность пароля: {passwordStrength.label}
                  </p>
                </>
              )}
              <p className="text-xs text-gray-500 dark:text-neutral-400">От 8 символов</p>
            </div>
          )}
        </div>
        {registering && (
          <label className={labelClass}>Повторите пароль
            <input className={inputClass} name="confirmPassword" type="password" required minLength={8} maxLength={128} autoComplete="new-password" />
          </label>
        )}
        {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
        <button type="submit" className={primaryBtn} disabled={pending}>
          {pending ? "Подождите…" : registering ? "Зарегистрироваться" : "Войти"}
        </button>
        <Link href={registering ? "/login" : "/register"} className="text-sm font-semibold underline">
          {registering ? "Уже есть аккаунт? Войти" : "Создать аккаунт"}
        </Link>
      </form>
    </div>
  );
}
