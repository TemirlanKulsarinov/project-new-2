"use client";

import { useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { AppContext } from "@/context/AppContext";
import ChatNotificationSettings from "@/components/ChatNotificationSettings";
import BackBar from "@/components/BackBar";
import TimeAgo from "@/components/TimeAgo";
import { useMessageAnchor, useScrollToMessage } from "@/lib/useMessageAnchor";
import { messenger } from "@/lib/messenger";
import { cardClass, inputClass, primaryBtn } from "@/lib/ui";

type Group = {
  title: string; role: string;
  members: { id: number; username: string; role: string }[];
  messages: { id: number; senderId: number; text: string; replyId: number | null; createdAt: string }[];
};
const roles: Record<string, string> = { owner: "Владелец", admin: "Администратор", member: "Участник" };

export default function GroupPage() {
  const anchor = useMessageAnchor();
  const group = Number(useParams<{id:string}>().id);
  const { currentUser, users, ready } = useContext(AppContext);
  const [data, setData] = useState<Group>();
  const [replyTo,setReplyTo] = useState<Group["messages"][number]>();
  const sendKey = useRef<string>(undefined);
  const history = useRef<HTMLDivElement>(null);
  const historyKey = useRef("");
  const nearBottom = useRef(true);
  const [text, setText] = useState("");
  const [peer, setPeer] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const query = `?group=${group}${anchor ? `&anchor=${anchor}` : ""}`;
  useScrollToMessage(anchor,!!data?.messages.some(message => message.id === anchor));
  const draftKey = `secretspace-group-draft:${currentUser.id}:${group}`;
  const scrollKey = `${draftKey}:scroll`;
  useLayoutEffect(()=>{
    const element = history.current;
    if (anchor || !element) return;
    if (historyKey.current !== scrollKey) {
      historyKey.current = scrollKey;
      nearBottom.current = true;
      try {
        const saved = sessionStorage.getItem(scrollKey);
        if (saved !== null && Number.isFinite(Number(saved))) {
          element.scrollTop=Number(saved);
          nearBottom.current=element.scrollHeight-element.clientHeight-element.scrollTop<80;
          return;
        }
      } catch {}
    }
    if (nearBottom.current) element.scrollTop=element.scrollHeight;
  },[anchor,data?.messages.length,scrollKey]);
  const changeText = (value: string) => {
    sendKey.current = undefined;
    setText(value);
    try {
      if (value) localStorage.setItem(draftKey,JSON.stringify({text:value,key:sendKey.current}));
      else localStorage.removeItem(draftKey);
    } catch { setError("Не удалось сохранить черновик."); }
  };
  useEffect(() => {
    if (!ready) return;
    const timer = window.setTimeout(() => {
      try {
        const draft = localStorage.getItem(draftKey) ?? "";
        if (!draft.startsWith("{")) { setText(draft); return; }
        try {
          const restored = JSON.parse(draft);
          setText(typeof restored.text === "string" ? restored.text : draft);
          sendKey.current = typeof restored.key === "string" ? restored.key : undefined;
        } catch { setText(draft); }
      }
      catch { setError("Не удалось открыть черновик."); }
    },0);
    return () => window.clearTimeout(timer);
  },[draftKey,ready]);
  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    const load = () => {
      if (!document.hidden) void messenger<Group>(query, undefined, controller.signal).then(setData).catch((cause) => {
        if (!controller.signal.aborted) setError(cause.message);
      });
    };
    load();
    const event = (message: Event) => { if ((message as CustomEvent<{group?:number}>).detail.group === group) load(); };
    const timer = window.setInterval(load, 6500);
    window.addEventListener("secretspace-chat",event);
    return () => { controller.abort(); window.clearInterval(timer); window.removeEventListener("secretspace-chat",event); };
  }, [group, query, ready]);

  const update = async (body: Record<string, unknown>) => {
    if (busy) return false;
    setBusy(true);
    setError("");
    try {
      await messenger("", { ...body, group });
      void messenger<Group>(query).then(setData).catch(()=>{});
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Действие недоступно.");
      return false;
    } finally { setBusy(false); }
  };

  const mentions = text.match(/(?:^|\s)@([a-z0-9_]*)$/i)?.[1];
  return <div className={cardClass}>
    <BackBar fallback="/messages" label="Сообщения" />
    {error && <p role="alert" className="p-4 text-sm text-red-600">{error}</p>}
    {data && <>
      <header className="border-b border-gray-200 p-4 dark:border-neutral-800">
        <h1 className="text-xl font-bold">{data.title}</h1>
        {anchor && <Link href={`/messages/group/${group}`} className="text-sm font-semibold text-purple-700 dark:text-purple-300">К последним сообщениям</Link>}
        <ChatNotificationSettings scope="group" target={group} />
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer">Участники · {data.members.length}</summary>
          <ul className="mt-2 space-y-2">{data.members.map(member => <li key={member.id} className="flex flex-wrap gap-2">
            <Link href={`/u/${member.username}`} className="font-semibold hover:underline">@{member.username}</Link>
            <span>{roles[member.role]}</span>
            {data.role === "owner" && member.role !== "owner" && <button type="button" disabled={busy} className="underline"
              onClick={() => void update({ action: "groupMember", peer: member.id, role: member.role === "member" ? "admin" : "member" })}>
              {member.role === "member" ? "Назначить администратором" : "Снять полномочия"}
            </button>}
            {(data.role === "owner" && member.role !== "owner" || data.role === "admin" && member.role === "member") &&
              <button type="button" disabled={busy} className="underline" onClick={() => void update({ action: "groupMember", peer: member.id, role: "remove" })}>Удалить из группы</button>}
          </li>)}</ul>
          {data.role !== "member" && <form className="mt-3 flex flex-wrap gap-2" onSubmit={async event => {
            event.preventDefault();
            const target = Object.values(users).find(user => user.username === peer.trim().replace(/^@/, "").toLowerCase());
            if (!target) { setError("Пользователь не найден."); return; }
            if (await update({ action: "groupMember", peer: target.id, role: "member" })) setPeer("");
          }}>
            <input className={inputClass} aria-label="Логин участника" placeholder="@логин" value={peer} onChange={event => setPeer(event.target.value)} />
            <button className={primaryBtn} disabled={busy || !peer.trim()}>Добавить участника</button>
          </form>}
        </details>
      </header>
      <div ref={history} onScroll={event=>{
        if (anchor) return;
        const {scrollTop,clientHeight,scrollHeight} = event.currentTarget;
        nearBottom.current=scrollHeight-clientHeight-scrollTop<80;
        try {
          if (nearBottom.current) sessionStorage.removeItem(scrollKey);
          else sessionStorage.setItem(scrollKey,String(scrollTop));
        } catch {}
      }} className="max-h-[60vh] min-h-40 space-y-2 overflow-y-auto p-4">
        {data.messages.map(message => {
          const member = data.members.find(item => item.id === message.senderId);
          const own = message.senderId === currentUser.id;
          return <article id={`chat-message-${message.id}`} data-search-hit={message.id === anchor} key={message.id} className={`w-fit max-w-[90%] rounded-2xl p-3 text-sm ${own ? "ml-auto bg-purple-700 text-white" : "bg-gray-100 dark:bg-neutral-800"}`}>
            <p className="mb-1 text-xs font-semibold">@{member?.username ?? users[message.senderId]?.username ?? "участник"}</p>
            {message.replyId !== null && <blockquote className="mb-1 border-l-2 border-current pl-2 text-xs">{data.messages.find(item => item.id === message.replyId)?.text ?? "Ответ на сообщение"}</blockquote>}
            <p className="whitespace-pre-wrap break-words">{message.text.split(/(@[a-z0-9_]+)/gi).map((part,index) =>
              part.startsWith("@") && data.members.some(item => item.username === part.slice(1).toLowerCase())
                ? <Link key={index} className="font-semibold underline" href={`/u/${part.slice(1).toLowerCase()}`}>{part}</Link> : part)}</p>
            <button type="button" className="mr-2 text-xs underline" onClick={() => setReplyTo(message)}>Ответить</button>
            <TimeAgo ts={Date.parse(message.createdAt)} className="mt-1 text-xs opacity-80" />
          </article>;
        })}
      </div>
      <form className="space-y-2 border-t border-gray-200 p-4 dark:border-neutral-800" onSubmit={async event => {
        event.preventDefault();
        if (!text.trim() || busy) return;
        sendKey.current ??= crypto.randomUUID();
        try { localStorage.setItem(draftKey,JSON.stringify({text,key:sendKey.current})); } catch {}
        if (await update({action:"groupMessage",text,replyTo:replyTo?.id,clientKey:sendKey.current})) {
          changeText(""); setReplyTo(undefined);
        }
      }}>
        {replyTo && <p className="truncate text-sm">Ответ: {replyTo.text} <button type="button" className="underline" onClick={() => setReplyTo(undefined)}>Отмена</button></p>}
        {mentions !== undefined && <div className="flex flex-wrap gap-2">{data.members.filter(member => member.username.startsWith(mentions.toLowerCase())).slice(0,5).map(member =>
          <button type="button" key={member.id} className="rounded-full border px-2 py-1 text-sm" onClick={() => changeText(text.replace(/@[a-z0-9_]*$/i, `@${member.username} `))}>@{member.username}</button>
        )}</div>}
        <textarea className={inputClass} aria-label="Сообщение группе" placeholder="Напишите сообщение…" value={text} maxLength={1000} onChange={event => changeText(event.target.value)} />
        <button className={primaryBtn} disabled={busy || !text.trim()}>Отправить</button>
      </form>
    </>}
  </div>;
}
