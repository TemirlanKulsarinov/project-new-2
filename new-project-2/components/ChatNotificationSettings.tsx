"use client";

import { useEffect, useState } from "react";
import { messenger } from "@/lib/messenger";

type Rule = {mode: "mute" | "mentions"; untilAt: string | null};
export default function ChatNotificationSettings({scope,target}: {scope:"group"|"peer";target:number}) {
  const [rule,setRule] = useState<Rule|null>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void messenger<Rule|null>(`?notification=${scope}&target=${target}`,undefined,controller.signal).then(setRule).catch(cause => {
      if (!controller.signal.aborted) setError(cause.message);
    });
    return () => controller.abort();
  },[scope,target]);

  const save = async (mode: "all"|"mute"|"mentions", until: number|null) => {
    setBusy(true);
    setError("");
    try {
      await messenger("",{action:"notification",scope,target,mode,until});
      setRule(mode === "all" ? null : {mode,untilAt:until === null ? null : new Date(until).toISOString()});
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Не удалось изменить уведомления."); }
    finally { setBusy(false); }
  };

  return <details className="text-sm">
    <summary className="cursor-pointer">Уведомления чата</summary>
    <p className="mt-1 text-xs text-gray-500">
      {rule?.mode === "mentions" ? "Только упоминания и ответы" : rule?.mode === "mute"
        ? rule.untilAt ? `Выключены до ${new Date(rule.untilAt).toLocaleString("ru-RU")}` : "Выключены"
        : rule === undefined ? "Загрузка…" : "Включены"}
    </p>
    <div className="mt-2 flex flex-wrap gap-2 [&>button]:rounded-full [&>button]:border [&>button]:px-2 [&>button]:py-1">
      <button type="button" disabled={busy} onClick={() => void save("all",null)}>Включить</button>
      <button type="button" disabled={busy} onClick={() => void save("mute",Date.now()+3600_000)}>На час</button>
      <button type="button" disabled={busy} onClick={() => {
        const now = new Date();
        const morning = new Date(now);
        morning.setHours(8,0,0,0);
        if (morning <= now) morning.setDate(morning.getDate()+1);
        void save("mute",morning.getTime());
      }}>До утра</button>
      <button type="button" disabled={busy} onClick={() => void save("mute",null)}>Бессрочно</button>
      {scope === "group" && <button type="button" disabled={busy} onClick={() => void save("mentions",null)}>Только упоминания и ответы</button>}
    </div>
    {error && <p role="alert" className="mt-1 text-xs text-red-600">{error}</p>}
  </details>;
}
