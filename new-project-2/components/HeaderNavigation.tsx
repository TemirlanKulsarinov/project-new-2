import type { CSSProperties } from "react";
import Link from "next/link";

const navigation = [
  { href: "/", label: "Обзор", icon: "M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z" },
  { href: "/search", label: "Поиск", icon: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm5 12 4 4" },
  { href: "/following", label: "Подписки", icon: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M20 8v6m-3-3h6" },
  { href: "/messages", label: "Сообщения", icon: "M21 11.5a8.5 8.5 0 0 1-8.5 8.5c-1.5 0-3-.4-4.2-1.1L3 21l1.8-5.4a8.5 8.5 0 1 1 16.2-4.1Z" },
  { href: "/saved", label: "Сохранённое", icon: "M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" },
];

// Стили навигации загружаются вместе с разметкой, включая обновления Next.js в режиме разработки.
const navigationStyles = `
.header-navigation {
  --nav-padding: .25rem;
  position: relative;
  isolation: isolate;
  display: flex;
  flex-wrap: nowrap;
  min-width: 0;
  width: 12rem;
  padding: var(--nav-padding);
  overflow: hidden;
  border-radius: 999px;
  background: linear-gradient(165deg, #ffffff14, transparent 60%), var(--glass-track);
  box-shadow: inset 0 0 0 1px #9783b326;
}

.header-navigation-indicator {
  position: absolute;
  z-index: -1;
  inset-block: var(--nav-padding);
  left: var(--nav-padding);
  width: calc((100% - 2 * var(--nav-padding)) * var(--nav-share));
  transform: translateX(calc(100% * var(--nav-index)));
  pointer-events: none;
  border-radius: inherit;
  background: linear-gradient(165deg, #ffffff32, transparent 70%), var(--glass-selection);
  box-shadow: inset 0 0 0 1px #ffffff70, inset 0 1px 1px #ffffff84, 0 2px 5px #21153627;
}

.dark .header-navigation-indicator {
  box-shadow: inset 0 0 0 1px #e6d6ff50, inset 0 1px 1px #ffffff28, 0 2px 5px #130b25a3;
}

.header-navigation-indicator[data-visible="false"] { opacity: 0; }

.header-navigation-link {
  display: flex;
  flex: 1 1 0;
  min-width: 0;
  min-height: 2.25rem;
  align-items: center;
  justify-content: center;
  gap: .375rem;
  border-radius: inherit;
  white-space: nowrap;
  font-size: .75rem;
  font-weight: 600;
}

.header-navigation-link:hover { background: var(--glass-hover); }
.header-navigation-link:focus-visible { outline: 2px solid #9c5dec; outline-offset: -2px; }
.header-navigation-link[aria-current="page"] { color: #5726a4; }
.dark .header-navigation-link[aria-current="page"] { color: #f2dfff; }

@media (prefers-reduced-motion: no-preference) {
  .header-navigation-indicator {
    transition: transform .34s cubic-bezier(.2,.85,.27,1), opacity .2s ease;
  }
}

.header-navigation-link svg {
  width: 18px;
  height: 18px;
  flex: none;
}

.header-navigation-label { display: none; }

@media (min-width: 768px) {
  .header-navigation { width: 37rem; }
  .header-navigation-label { display: inline; }
}
`;

export default function HeaderNavigation({ pathname }: { pathname: string }) {
  const activeIndex = navigation.findIndex(({ href }) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`)
  );

  return (
    <>
      <style>{navigationStyles}</style>
      <nav aria-label="Основное меню" className="header-navigation"
        style={{
          "--nav-share": 1 / navigation.length,
          "--nav-index": Math.max(0, activeIndex),
        } as CSSProperties}>
        <span className="header-navigation-indicator" aria-hidden="true" data-visible={activeIndex >= 0} />
        {navigation.map(({ href, label, icon }, index) => (
          <Link key={href} href={href} aria-label={label} title={label}
            aria-current={activeIndex === index ? "page" : undefined}
            className="header-navigation-link">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={icon} />
            </svg>
            <span className="header-navigation-label">{label}</span>
          </Link>
        ))}
      </nav>
    </>
  );
}
