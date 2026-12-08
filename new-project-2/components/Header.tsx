"use client";
import React, { useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AppContext, FEED_PREFS_KEY } from "@/context/AppContext";
import AccountSwitcher from "@/components/AccountSwitcher";
import Avatar from "@/components/Avatar";
import VerifiedBadge from "@/components/VerifiedBadge";
import ModeratorBadge from "@/components/ModeratorBadge";
import NotificationsBell from "@/components/NotificationsBell";
import { FEED_ROTATION_KEY } from "@/lib/trends";
import { useDismiss } from "@/lib/useModal";

const navigation = [
  { href: "/", label: "Обзор", icon: "M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z" },
  { href: "/following", label: "Подписки", icon: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M20 8v6m-3-3h6" },
  { href: "/messages", label: "Сообщения", icon: "M21 11.5a8.5 8.5 0 0 1-8.5 8.5c-1.5 0-3-.4-4.2-1.1L3 21l1.8-5.4a8.5 8.5 0 1 1 16.2-4.1Z" },
  { href: "/saved", label: "Сохранённое", icon: "M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" },
];

// Загружаемые из браузера данные могут обновиться до гидратации шапки.
const subscribeHydration = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

export default function Header() {
  const {
    ready, authStatus, posts, accountReports, currentUser, isModerator, theme: currentTheme, toggleTheme, resetData, signOut,
  } = useContext(AppContext);
  const hydrated = useSyncExternalStore(subscribeHydration, clientSnapshot, serverSnapshot);
  const theme = hydrated ? currentTheme : "light";
  const pathname = usePathname();
  const onAccountForm = pathname === "/login" || pathname === "/register";
  const activeIndex = navigation.findIndex(({ href }) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`)
  );
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, menuRef);

  const [feedHeaderHidden, setFeedHeaderHidden] = useState(false);
  useEffect(() => {
    if (pathname !== "/") return;
    let anchor = Math.max(0, window.scrollY);
    const onScroll = () => {
      const y = Math.max(0, window.scrollY);
      if (y <= 72 || y <= anchor - 8) {
        setFeedHeaderHidden(false);
      } else if (y >= anchor + 8) {
        setFeedHeaderHidden(true);
      } else {
        return;
      }
      anchor = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [pathname]);

  const pendingReports =
    posts.filter((p) => p.reports.length > 0 || p.deletionRequested).length +
    posts.reduce((sum, p) => sum + p.comments.filter((c) => c.reports.length > 0).length, 0) +
    accountReports.length;

  // Клик по логотипу полностью перезагружает страницу: лента обновляется, фильтры сбрасываются
  const onLogoClick = (e: React.MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    try {
      const rotation = Number(sessionStorage.getItem(FEED_ROTATION_KEY)) || 0;
      sessionStorage.setItem(FEED_ROTATION_KEY, String(rotation + 1));
      localStorage.removeItem(FEED_PREFS_KEY);
    } catch {}
    if (pathname === "/") {
      e.preventDefault();
      window.location.reload();
    }
  };

  const themeButton = (
    <button
      type="button"
      onClick={toggleTheme}
      disabled={!hydrated || !ready}
      role="switch"
      aria-checked={theme === "dark"}
      aria-label={theme === "dark" ? "Включить светлую тему" : "Включить тёмную тему"}
      className={onAccountForm ? "glass-icon auth-theme-toggle" : "glass-icon"}
    >
      <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {theme === "dark" ? (
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M19 5l-1.5 1.5m-11 11L5 19" />
          </>
        ) : (
          <path d="M20.8 15.4A9 9 0 0 1 8.6 3.2a9 9 0 1 0 12.2 12.2Z" />
        )}
      </svg>
    </button>
  );

  return (
    <header className="glass-header" data-feed-hidden={pathname === "/" && feedHeaderHidden && !open}>
      <div className="glass-header-panel">
        {/* Логотип в левом углу */}
        <a
          href={authStatus === "signed-in" ? "/" : "/login"}
          onClick={authStatus === "signed-in" ? onLogoClick : undefined}
          aria-label={authStatus === "signed-in" ? "SecretSpace: обновить ленту" : "SecretSpace: вход"}
          className="flex items-center gap-2 text-base font-bold tracking-tight text-black dark:text-white hover:opacity-70 transition flex-shrink-0"
        >
          <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-violet-600 via-fuchsia-500 to-orange-500 flex items-center justify-center" aria-hidden>
            <svg className="w-5 h-5 text-white" viewBox="0 0 24 24" fill="currentColor">
              <circle cx="12" cy="9" r="3.6" />
              <path d="M7 19l1.7-5h6.6L17 19z" />
            </svg>
          </span>
          <span className={onAccountForm ? undefined : "hidden lg:inline"}>SecretSpace</span>
        </a>

        {!onAccountForm && hydrated && ready && authStatus === "signed-in" && (
          <nav aria-label="Основное меню" className="glass-slider" data-active={activeIndex >= 0}
            style={{ "--glass-index": Math.max(0, activeIndex) } as CSSProperties}>
            <span className="glass-slider-indicator" aria-hidden="true" />
            {navigation.map(({ href, label, icon }, index) => (
              <Link key={href} href={href} aria-label={label} title={label}
                aria-current={activeIndex === index ? "page" : undefined}
                className="glass-nav-link">
                <svg className="h-[18px] w-[18px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                  strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d={icon} />
                </svg>
                <span className="hidden md:inline">{label}</span>
              </Link>
            ))}
          </nav>
        )}

        {!onAccountForm && <div className="glass-header-controls">
          {themeButton}

          {!hydrated || !ready || authStatus === "loading" ? (
            <div className="h-8 w-14 animate-pulse rounded-full bg-violet-500/10" aria-hidden="true" />
          ) : authStatus !== "signed-in" ? (
            <Link href="/login" className="glass-sign-in">Войти</Link>
          ) : (
            <>
              <NotificationsBell />

              <div className="relative" ref={menuRef}>
                <button
                  onClick={() => setOpen((o) => !o)}
                  aria-haspopup="menu"
                  aria-expanded={open}
                  aria-label="Меню аккаунта"
                  className="glass-account"
                >
                  <Avatar src={currentUser.image} sizeClass="w-7 h-7" />
                  <span className="hidden lg:inline text-sm font-semibold text-gray-900 dark:text-gray-100 max-w-[90px] truncate">
                    {currentUser.firstName}
                  </span>
                  <svg
                    className={`hidden lg:block w-4 h-4 text-gray-500 transition-transform ${open ? "rotate-180" : ""}`}
                    viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
                  >
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </button>

                {open && (
                  <div
                    role="menu"
                    className="account-menu absolute right-0 mt-2 w-[min(20rem,calc(100vw-2rem))] bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl shadow-2xl max-h-[min(34rem,calc(100dvh-5rem))] overflow-y-auto"
                  >
                    {/* Текущий аккаунт */}
                    <div className="p-4 flex items-center gap-3 border-b border-gray-100 dark:border-neutral-800">
                      <Avatar src={currentUser.image} sizeClass="w-12 h-12" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1 font-bold text-black dark:text-white">
                          <span className="truncate">{currentUser.firstName} {currentUser.lastName}</span>
                          {currentUser.verified && <VerifiedBadge />}
                        </div>
                        <div className="text-sm text-gray-500 dark:text-neutral-400 truncate">@{currentUser.username}</div>
                        {isModerator && <ModeratorBadge className="mt-1" />}
                      </div>
                    </div>

                    {[
                      { href: `/u/${currentUser.username}`, label: "Мой профиль" },
                      { href: "/settings", label: "Настройки профиля" },
                    ].map((item) => (
                      <Link
                        key={item.href}
                        role="menuitem"
                        href={item.href}
                        onClick={close}
                        className="block px-4 py-3 text-sm font-semibold text-black dark:text-white hover:bg-gray-50 dark:hover:bg-neutral-800 transition"
                      >
                        {item.label}
                      </Link>
                    ))}
                    {isModerator && (
                      <Link
                        role="menuitem"
                        href="/moderation"
                        onClick={close}
                        className="px-4 py-3 text-sm font-semibold text-black dark:text-white hover:bg-gray-50 dark:hover:bg-neutral-800 transition flex items-center justify-between border-t border-gray-100 dark:border-neutral-800"
                      >
                        Панель модерации
                        {pendingReports > 0 && (
                          <span className="text-xs font-bold bg-red-500 text-white rounded-full px-2 py-0.5">{pendingReports}</span>
                        )}
                      </Link>
                    )}

                    <AccountSwitcher inMenu />
                    <div className="border-t border-gray-100 dark:border-neutral-800">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => void signOut()}
                        className="w-full px-4 py-3 text-left text-sm font-semibold hover:bg-gray-50 dark:hover:bg-neutral-800"
                      >
                        Выйти из аккаунта
                      </button>
                      <button
                        role="menuitem"
                        onClick={() => {
                          if (window.confirm("Сбросить локальные посты, комментарии и черновики?")) resetData();
                        }}
                        className="w-full text-left px-4 py-2.5 text-xs text-gray-500 dark:text-neutral-500 hover:bg-gray-50 dark:hover:bg-neutral-800 transition"
                      >
                        Сбросить демо-данные
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>}
      </div>
      {onAccountForm && themeButton}
    </header>
  );
}
