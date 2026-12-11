"use client";

import { useEffect, useState } from "react";
import TimeAgo from "@/components/TimeAgo";

type Session = {id:string;current:boolean;createdAt:number};
async function load(signal?: AbortSignal): Promise<Session[]> {
  const response = await fetch("/api/account/sessions",{signal,cache:"no-store"});
  if (!response.ok) throw new Error("Список сеансов недоступен.");
  return response.json();
}

export default function ActiveSessions() {
  const [sessions,setSessions] = useState<Session[]>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  useEffect(()=>{
    const controller = new AbortController();
    void load(controller.signal).then(setSessions).catch(error=>{ if (!controller.signal.aborted) setError(error.message); });
    return ()=>controller.abort();
  },[]);
  async function revoke(id:string) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/account/sessions?id=${id}`,{method:"DELETE"});
      if (!response.ok) throw new Error("Не удалось завершить сеанс.");
      setSessions(await load());
    } catch (error) { setError(error instanceof Error ? error.message : "Не удалось завершить сеанс."); }
    finally { setBusy(false); }
  }
  return <section className="mx-auto grid max-w-lg gap-3 border-t border-gray-200 p-5 dark:border-neutral-800">
    <h2 className="text-lg font-bold">Активные сеансы</h2>
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    {!sessions && !error && <p role="status" className="text-sm">Загружаем сеансы…</p>}
    <ul className="grid gap-2">{sessions?.map(session=><li key={session.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gray-200 p-3 text-sm dark:border-neutral-800">
      <span>{session.current ? "Текущий сеанс" : "Другой сеанс"} <span className="block text-xs text-gray-500">Вход <TimeAgo ts={session.createdAt} /></span></span>
      {!session.current && <button type="button" disabled={busy} className="font-semibold underline" onClick={()=>void revoke(session.id)}>Завершить</button>}
    </li>)}</ul>
    {sessions?.some(session=>!session.current) && <button type="button" disabled={busy} className="w-fit rounded-full border px-4 py-2 text-sm font-semibold" onClick={()=>void revoke("others")}>Завершить остальные сеансы</button>}
  </section>;
}
