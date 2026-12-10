"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import TimeAgo from "@/components/TimeAgo";
import { inputClass } from "@/lib/ui";
import { messageKinds, type MessageSearchHit } from "@/lib/messageSearch";

export type SearchFilters = {q: string; chat: string; from: string; to: string; kind: string};
export const emptyMessageSearch: SearchFilters = {q:"",chat:"",from:"",to:"",kind:"all"};
type Results = {hits: MessageSearchHit[]; hasMore: boolean};

function queryFor(filters: SearchFilters) {
  const params = new URLSearchParams({q:filters.q.trim(),chat:filters.chat,kind:filters.kind});
  if (filters.from) params.set("from",new Date(`${filters.from}T00:00:00`).toISOString());
  if (filters.to) {
    const day = new Date(`${filters.to}T00:00:00`);
    day.setDate(day.getDate()+1);
    params.set("before",day.toISOString());
  }
  return params;
}

async function findMessages(filters: SearchFilters, page: number, signal: AbortSignal): Promise<Results> {
  const params = queryFor(filters);
  params.set("page",String(page));
  const response = await fetch(`/api/messenger/search?${params}`,{signal,cache:"no-store"});
  if (!response.ok) throw new Error((await response.json()).error ?? "Не удалось выполнить поиск.");
  return response.json();
}

function Match({value, needle, snippet = false}: {value:string;needle:string;snippet?:boolean}) {
  const index = needle ? value.toLowerCase().indexOf(needle.toLowerCase()) : -1;
  const start = snippet ? Math.max(0,index-36) : 0;
  const end = snippet ? Math.max(start+130,index+needle.length) : value.length;
  if (index < 0) return <>{value.slice(start,end)}{value.length>end && "…"}</>;
  return <>{start>0 && "…"}{value.slice(start,index)}
    <mark className="rounded-sm bg-purple-100 text-purple-900 dark:bg-purple-900 dark:text-purple-100">{value.slice(index,index+needle.length)}</mark>
    {value.slice(index+needle.length,end)}{value.length>end && "…"}</>;
}

export default function MessageSearch({filters,onChange,chats,onClose}: {
  filters: SearchFilters; onChange: (next:SearchFilters)=>void;
  chats: {value:string;label:string}[]; onClose:()=>void;
}) {
  const [results,setResults] = useState<Results>();
  const [error,setError] = useState("");
  const [loaded,setLoaded] = useState<SearchFilters>();
  const [page,setPage] = useState(0);
  const [loadingMore,setLoadingMore] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController>(null);
  const active = Boolean(filters.q.trim() || filters.chat || filters.from || filters.to || filters.kind !== "all");
  const invalid = Boolean(filters.from && filters.to && filters.from > filters.to);
  useEffect(() => { input.current?.focus({preventScroll:true}); },[]);
  useEffect(() => {
    if (!active || invalid) return;
    const controller = new AbortController();
    request.current = controller;
    const delay = window.setTimeout(async () => {
      try {
        const next = await findMessages(filters,0,controller.signal);
        if (controller.signal.aborted) return;
        setResults(next);
        setPage(0);
        setError("");
      } catch (cause) {
        if (controller.signal.aborted) return;
        setResults(undefined);
        setError(cause instanceof Error ? cause.message : "Не удалось выполнить поиск.");
      } finally {
        if (!controller.signal.aborted) {setLoaded(filters);setLoadingMore(false);}
      }
    },240);
    return () => {window.clearTimeout(delay);controller.abort();};
  },[active,filters,invalid]);

  const more = async () => {
    const controller = request.current;
    if (!controller || loadingMore) return;
    setLoadingMore(true);
    setError("");
    try {
      const next = await findMessages(filters,page+1,controller.signal);
      if (controller.signal.aborted) return;
      setResults(old => {
        const seen = new Set(old?.hits.map(hit => `${hit.scope}:${hit.id}`));
        return {...next,hits:[...(old?.hits ?? []),...next.hits.filter(hit => !seen.has(`${hit.scope}:${hit.id}`))]};
      });
      setPage(page+1);
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Не удалось загрузить результаты.");
    } finally {if (!controller.signal.aborted) setLoadingMore(false);}
  };

  const change = (key: keyof SearchFilters,value:string) => onChange({...filters,[key]:value});
  const current = loaded === filters;
  const needle = filters.q.trim();
  return <section className="surface-enter" aria-label="Поиск по перепискам" onKeyDown={event => {
    if (event.key === "Escape" && !event.defaultPrevented) {event.preventDefault();onClose();}
  }}>
    <div className="space-y-3 border-b border-gray-200 p-4 dark:border-neutral-800">
      <div className="flex items-center gap-2">
        <input ref={input} type="search" aria-label="Поиск по всем перепискам" placeholder="Текст сообщения или имя файла" maxLength={100}
          className={`${inputClass} min-w-0 flex-1`} value={filters.q} onChange={event => change("q",event.target.value)} />
        <button type="button" className="shrink-0 text-sm font-semibold" onClick={onClose}>Закрыть поиск</button>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 [&_label]:grid [&_label]:min-w-0 [&_label]:gap-1 [&_label]:text-xs">
        <label>Переписка<select className={inputClass} value={filters.chat} onChange={event => change("chat",event.target.value)}>
          <option value="">Все чаты</option>{chats.map(chat => <option key={chat.value} value={chat.value}>{chat.label}</option>)}
        </select></label>
        <label>Тип<select className={inputClass} value={filters.kind} onChange={event => change("kind",event.target.value)}>
          {messageKinds.map(([value,label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label>Дата с<input type="date" className={inputClass} value={filters.from} onChange={event => change("from",event.target.value)} /></label>
        <label>Дата по<input type="date" className={inputClass} value={filters.to} onChange={event => change("to",event.target.value)} /></label>
      </div>
      {active && <button type="button" onClick={() => onChange({...emptyMessageSearch})} className="text-xs font-semibold text-purple-700 dark:text-purple-300">Сбросить фильтры</button>}
    </div>
    {invalid ? <p role="alert" className="p-4 text-sm text-red-600">Начальная дата должна быть раньше конечной или совпадать с ней.</p>
      : !active ? <p className="p-5 text-sm text-gray-500">Введите запрос или выберите фильтр.</p>
      : !current ? <p role="status" className="p-5 text-sm text-gray-500">Ищем сообщения…</p>
      : <>
        {error && <p role="alert" className="p-4 text-sm text-red-600">{error}</p>}
        {!error && !results?.hits.length && <p role="status" className="p-5 text-sm text-gray-500">Сообщения не найдены.</p>}
        {!!results?.hits.length && <ul className="surface-enter divide-y divide-gray-100 dark:divide-neutral-800">
          {results.hits.map(hit => <li key={`${hit.scope}:${hit.id}`}>
            <Link href={`${hit.route}?message=${hit.id}`} className="block space-y-1 p-4 transition-colors hover:bg-purple-50 focus-visible:bg-purple-50 dark:hover:bg-purple-950/30 dark:focus-visible:bg-purple-950/30">
              <span className="flex items-start justify-between gap-2">
                <span className="min-w-0 truncate text-sm font-bold">{hit.chat} <span className="font-normal text-gray-500">· @{hit.sender}</span></span>
                <TimeAgo ts={Date.parse(hit.createdAt)} className="shrink-0 text-xs text-gray-500" />
              </span>
              {hit.text && <span className="block break-words text-sm"><Match value={hit.text} needle={needle} snippet /></span>}
              {hit.files.map((file,index) => <span key={index} className="block break-all text-xs text-purple-700 dark:text-purple-300"><Match value={file.name} needle={needle} /></span>)}
            </Link>
          </li>)}
        </ul>}
        {results?.hasMore && <button type="button" onClick={() => void more()} disabled={loadingMore} className="m-4 rounded-full border px-4 py-2 text-sm font-semibold disabled:opacity-50">
          {loadingMore ? "Загружаем…" : "Показать ещё"}
        </button>}
      </>}
  </section>;
}
