"use client";

import { useEffect, useState } from "react";
import type { SocialStats } from "@/lib/social";

export default function ModerationStats() {
  const [days, setDays] = useState(7);
  const [result, setResult] = useState<{days: number; stats?: SocialStats}>();
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/social?stats=${days}`, {signal:controller.signal})
      .then(async (response) => {
        if (!response.ok) throw new Error("Ошибка статистики");
        setResult({days,stats:await response.json()});
      })
      .catch(() => { if (!controller.signal.aborted) setResult({days}); });
    return () => controller.abort();
  }, [days]);

  const stats = result?.days === days ? result.stats : undefined;
  return (
    <section className="space-y-3 border-b border-gray-200 p-5 dark:border-neutral-800">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">Активность сайта</h2>
        <select aria-label="Период статистики" value={days} onChange={(event)=>setDays(Number(event.target.value))}
          className="rounded-lg bg-gray-100 p-2 text-sm dark:bg-neutral-900">
          <option value={1}>24 часа</option><option value={7}>7 дней</option><option value={30}>30 дней</option>
        </select>
      </div>
      {stats ? <dl className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {[
          ["Регистрации", stats.registrations],
          ["Активные авторы", stats.activeAuthors],
          ["Раскрытия", stats.revealed],
          ["Решения", stats.handled],
          ["Среднее время разбора", stats.averageReviewMinutes === null ? "—" : `${stats.averageReviewMinutes} мин`],
        ].map(([label,value]) => <div key={label} className="rounded-xl bg-gray-100 p-3 dark:bg-neutral-900">
          <dt className="text-xs text-gray-500 dark:text-neutral-400">{label}</dt>
          <dd className="text-lg font-bold">{value}</dd>
        </div>)}
      </dl> : <p role="status" className="text-sm text-gray-500">
        {result?.days === days ? "Статистика недоступна." : "Загружаем статистику…"}
      </p>}
    </section>
  );
}
