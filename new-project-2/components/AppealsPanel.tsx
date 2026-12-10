"use client";

import { useContext, useEffect, useState } from "react";
import { AppContext } from "@/context/AppContext";
import { restrictionLabels, type AppealRecord } from "@/lib/social";
import { cardClass, inputClass, primaryBtn } from "@/lib/ui";

export default function AppealsPanel({reviewOnly = false}: {reviewOnly?: boolean}) {
  const {isModerator} = useContext(AppContext);
  const [review,setReview] = useState(reviewOnly);
  const [records,setRecords] = useState<AppealRecord[]>();
  const [error,setError] = useState("");

  useEffect(()=>{
    const signal = new AbortController();
    fetch(`/api/appeals${review ? "?review" : ""}`,{signal:signal.signal,cache:"no-store"})
      .then(async (response)=>{
        if (!response.ok) throw new Error();
        setRecords(await response.json());
      }).catch(()=>{if (!signal.signal.aborted) setError("Не удалось загрузить апелляции.");});
    return ()=>signal.abort();
  },[review]);

  return <div className={`${reviewOnly ? "" : cardClass} space-y-4 p-5`}>
    {reviewOnly ? <h2 className="text-xl font-bold">Апелляции</h2> : <h1 className="text-xl font-bold">Апелляции</h1>}
    {!reviewOnly && isModerator && <button type="button" className={primaryBtn} onClick={()=>{
      setRecords(undefined);setError("");setReview(!review);
    }}>{review ? "Мои ограничения" : "Рассмотреть апелляции"}</button>}
    {error && <p role="alert">{error}</p>}
    {!records && !error && <p role="status">Загрузка…</p>}
    {records?.length === 0 && <p>{review ? "Апелляций пока нет." : "У вас нет ограничений."}</p>}
    {records?.map((record)=><AppealCard key={record.id} record={record} review={review} onUpdate={(changes)=>
      setRecords((items)=>items?.map((item)=>item.id===record.id ? {...item,...changes}:item))
    }/>)}
  </div>;
}

function AppealCard({record,review,onUpdate}: {record:AppealRecord;review:boolean;onUpdate:(changes:Partial<AppealRecord>)=>void}) {
  const [text,setText] = useState("");
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const submit = async (decision?: "accepted" | "rejected")=>{
    if (busy || !text.trim()) return;
    setBusy(true);setError("");
    const message = text.trim();
    try {
      const response = await fetch("/api/appeals",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:record.id,message,decision})});
      if (!response.ok) throw new Error((await response.json()).error);
      onUpdate(decision ? { decision,response:message } : { message });
    } catch (cause) {setError(cause instanceof Error ? cause.message : "Не удалось отправить.");}
    finally {setBusy(false);}
  };
  return <article className="space-y-2 rounded-xl border border-gray-200 p-4 dark:border-neutral-800">
    <h2 className="font-semibold">{restrictionLabels[record.kind]}{review && ` · @${record.username}`}</h2>
    <p className="text-sm">{record.reason}</p>
    {record.liftedAt ? <p className="text-sm">Мера снята</p> : record.endsAt && <p className="text-sm">До {new Date(record.endsAt).toLocaleString("ru-RU")}</p>}
    {record.message && <p className="break-words whitespace-pre-wrap text-sm">{record.message}</p>}
    {record.decision ? <p className="break-words text-sm"><strong>{record.decision==="accepted" ? "Принята" : "Отклонена"}</strong> · {record.response}</p>
      : record.message && !review ? <p role="status" className="text-sm">На рассмотрении</p>
      : <form className="space-y-2" onSubmit={(event)=>{event.preventDefault(); if (!review) void submit();}}>
        <textarea value={text} onChange={(event)=>setText(event.target.value)} maxLength={review?500:1000} required
          aria-label={review ? "Ответ модератора" : "Текст апелляции"} className={inputClass} />
        {review ? <div className="flex gap-2">
          <button type="button" className={primaryBtn} disabled={busy||!text.trim()} onClick={()=>void submit("accepted")}>Принять и снять меру</button>
          <button type="button" className="rounded-full border px-3 py-2 text-sm" disabled={busy||!text.trim()} onClick={()=>void submit("rejected")}>Отклонить</button>
        </div> : <button className={primaryBtn} disabled={busy||!text.trim()}>Отправить апелляцию</button>}
      </form>}
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
  </article>;
}
