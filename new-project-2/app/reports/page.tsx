"use client";

import { useContext, useEffect, useState } from "react";
import Link from "next/link";
import { AppContext } from "@/context/AppContext";
import BackBar from "@/components/BackBar";
import TimeAgo from "@/components/TimeAgo";
import { cardClass } from "@/lib/ui";

type Receipt = {id:number;kind:"post"|"comment"|"account";reason:string;createdAt:string;closedAt:string|null;outcome:string|null;inReview:boolean};
const titles = {post:"Публикация",comment:"Комментарий",account:"Профиль"};
export default function ReportsPage() {
  const {currentUser} = useContext(AppContext);
  const [items,setItems] = useState<Receipt[]>();
  const [error,setError] = useState("");
  useEffect(()=>{
    const controller = new AbortController();
    const load = async ()=>{
      try {
        const response = await fetch("/api/reports",{cache:"no-store",signal:controller.signal});
        if (!response.ok) throw new Error("Не удалось загрузить жалобы.");
        setItems(await response.json());
        setError("");
      } catch (error) { if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "Жалобы недоступны."); }
    };
    void load();
    const timer = window.setInterval(()=>{if(!document.hidden) void load();},15000);
    return ()=>{controller.abort();window.clearInterval(timer);};
  },[currentUser.id]);
  return <div className={cardClass}>
    <BackBar label="Назад" fallback="/settings" />
    <section className="grid gap-3 p-5">
      <h1 className="text-2xl font-black">Мои жалобы</h1>
      <Link href="/appeals" className="w-fit text-sm font-semibold underline">Ограничения и апелляции</Link>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {!items && !error && <p role="status" className="text-sm">Загружаем жалобы…</p>}
      {items?.length===0 && <p className="text-sm text-gray-500">Вы ещё не отправляли жалобы.</p>}
      <ul className="grid gap-2">{items?.map(item=><li key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gray-200 p-4 dark:border-neutral-800">
        <div><p className="font-bold">{titles[item.kind]}</p><p className="text-sm">{item.reason}</p>
          <TimeAgo ts={Date.parse(item.closedAt ?? item.createdAt)} className="text-xs text-gray-500" /></div>
        <span className="rounded-full bg-purple-100 px-3 py-1 text-xs font-semibold text-purple-900 dark:bg-purple-900/45 dark:text-purple-200">
          {!item.closedAt ? (item.inReview ? "На рассмотрении" : "Ожидает решения") : item.outcome==="dismiss" ? "Жалоба отклонена"
            : item.outcome==="delete" || item.outcome==="approve" ? "Материал удалён" : "Жалоба закрыта"}
        </span>
      </li>)}</ul>
    </section>
  </div>;
}
