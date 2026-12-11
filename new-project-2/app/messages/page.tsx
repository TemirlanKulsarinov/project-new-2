"use client";
import React, { useContext, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { messenger } from "@/lib/messenger";
import { AppContext, messagePreview, ChatMessage, User } from "@/context/AppContext";
import MessageSearch, { emptyMessageSearch, type SearchFilters } from "@/components/MessageSearch";
import Avatar from "@/components/Avatar";
import TimeAgo from "@/components/TimeAgo";
import { cardClass, inputClass } from "@/lib/ui";

interface Conversation {
  user: User;
  lastMessage: ChatMessage;
  unread: number;
}

export default function MessagesPage() {
  const { ready, currentUser, users, messages, blockedUserIds, blockedByUserIds } = useContext(AppContext);
  const [query, setQuery] = useState("");
  const [searchOpen,setSearchOpen] = useState(false);
  const [searchFilters,setSearchFilters] = useState<SearchFilters>(emptyMessageSearch);
  const searchButton = React.useRef<HTMLButtonElement>(null);
  const searchKey = `secretspace-message-search:${currentUser.id}`;
  useEffect(() => {
    if (!ready) return;
    const timer = window.setTimeout(() => {
      try {
        const restored = sessionStorage.getItem(searchKey);
        if (restored) {setSearchFilters(JSON.parse(restored));setSearchOpen(true);}
        else {setSearchFilters(emptyMessageSearch);setSearchOpen(false);}
      } catch {}
    },0);
    return () => window.clearTimeout(timer);
  },[ready,searchKey]);
  const saveSearch = (filters: SearchFilters) => {
    setSearchFilters(filters);
    try {sessionStorage.setItem(searchKey,JSON.stringify(filters));} catch {}
  };
  const closeSearch = () => {
    setSearchOpen(false);
    try {sessionStorage.removeItem(searchKey);} catch {}
    searchButton.current?.focus({preventScroll:true});
  };
  const router = useRouter();
  const [requests,setRequests] = useState<{username:string}[]>([]);
  const [groups, setGroups] = useState<{id:number;title:string}[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [members, setMembers] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    const load = () => {
      if (document.hidden) return;
      void messenger<{id:number;title:string}[]>("", undefined, controller.signal).then(setGroups).catch(() => {});
      void messenger<{username:string}[]>("?requests", undefined, controller.signal).then(setRequests).catch(() => {});
    };
    load();
    const timer = window.setInterval(load, 7000);
    window.addEventListener("secretspace-chat",load);
    return () => { controller.abort(); window.clearInterval(timer); window.removeEventListener("secretspace-chat",load); };
  }, [ready, currentUser.id]);
  const conversations = useMemo(() => {
    const latestByUser = new Map<number, ChatMessage>();
    const unreadByUser = new Map<number,number>();
    messages.forEach((message) => {
      if (message.fromUserId !== currentUser.id && message.toUserId !== currentUser.id) return;
      const userId = message.fromUserId === currentUser.id ? message.toUserId : message.fromUserId;
      if (message.toUserId === currentUser.id && !message.readAt)
        unreadByUser.set(userId,(unreadByUser.get(userId) ?? 0) + 1);
      const latest = latestByUser.get(userId);
      if (!latest || message.createdAt > latest.createdAt) latestByUser.set(userId, message);
    });

    return [...latestByUser.entries()]
      .map(([userId, lastMessage]): Conversation | null => {
        const user = users[userId];
        return user ? { user, lastMessage, unread: unreadByUser.get(userId) ?? 0 } : null;
      })
      .filter((conversation): conversation is Conversation => !!conversation)
      .sort((a, b) => b.lastMessage.createdAt - a.lastMessage.createdAt);
  }, [currentUser.id, messages, users]);

  const needle = query.trim().toLowerCase().replace(/^@/, "");
  const visible = conversations.filter(({ user }) =>
    `${user.username} ${user.firstName} ${user.lastName}`.toLowerCase().includes(needle)
  );

  return (
    <div className={cardClass}>
      <div className="border-b border-gray-200 px-5 py-4 dark:border-neutral-800">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-black text-black dark:text-white">Сообщения</h1>
          <button ref={searchButton} type="button" aria-expanded={searchOpen} className="rounded-full border border-purple-200 px-3 py-2 text-sm font-semibold text-purple-700 transition-colors hover:bg-purple-50 dark:border-purple-800 dark:text-purple-300 dark:hover:bg-purple-950"
            onClick={() => {
              if (searchOpen) closeSearch();
              else {saveSearch(searchFilters);setSearchOpen(true);}
            }}>Поиск сообщений</button>
        </div>
        {!searchOpen && <>
        <p className="mt-1 text-sm text-gray-500 dark:text-neutral-400">Личные переписки с другими пользователями.</p>
        <button type="button" className="mt-2 text-sm font-semibold text-purple-700 dark:text-purple-300" aria-expanded={createOpen}
          onClick={() => setCreateOpen(!createOpen)}>Создать группу</button>
        {createOpen && <form className="surface-enter mt-3 grid gap-2" onSubmit={async event => {
          event.preventDefault();
          if (busy) return;
          setError("");
          const handles = members.split(/[\s,]+/).filter(Boolean).map(handle => handle.replace(/^@/, "").toLowerCase());
          const ids = handles.map(handle => Object.values(users).find(user => user.username === handle)?.id);
          if (!ids.length || ids.some(id => !id || id === currentUser.id)) { setError("Проверьте логины участников."); return; }
          setBusy(true);
          try {
            const group = await messenger<{id:number}>("", { action: "createGroup", title: name, members: ids });
            router.push(`/messages/group/${group.id}`);
          } catch (cause) { setError(cause instanceof Error ? cause.message : "Не удалось создать группу."); }
          finally { setBusy(false); }
        }}>
          <input className={inputClass} aria-label="Название группы" placeholder="Название группы" required maxLength={60} value={name} onChange={event => setName(event.target.value)} />
          <input className={inputClass} aria-label="Логины участников" placeholder="@логины через запятую" required value={members} onChange={event => setMembers(event.target.value)} />
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <button disabled={busy} className="w-fit rounded-full bg-purple-700 px-4 py-2 text-sm font-bold text-white">Создать</button>
        </form>}
        {(conversations.length > 0 || groups.length > 0) && (
          <input type="search" aria-label="Поиск чатов" placeholder="Поиск чатов по имени или @логину"
            className={`${inputClass} mt-3 text-sm`} value={query} onChange={(event) => setQuery(event.target.value)} />
        )}
        </>}
      </div>
      {searchOpen ? <MessageSearch filters={searchFilters} onChange={saveSearch} onClose={closeSearch}
        chats={[
          ...conversations.map(({user}) => ({value:`peer:${user.id}`,label:`@${user.username}`})),
          ...groups.map(group => ({value:`group:${group.id}`,label:group.title})),
        ]} /> : <>
      {ready && requests.length>0 && <section className="surface-enter border-b border-gray-200 p-5 dark:border-neutral-800">
        <h2 className="mb-2 text-sm font-bold">Запросы на переписку</h2>
        <ul className="flex flex-wrap gap-2">{requests.map(({username})=><li key={username}>
          <Link className="block rounded-full border px-3 py-2 text-sm font-semibold hover:border-purple-500" href={`/messages/${username}`}>@{username}</Link>
        </li>)}</ul>
      </section>}
      {ready && groups.filter(group => group.title.toLowerCase().includes(needle)).map(group => <Link key={group.id}
        href={`/messages/group/${group.id}`} className="block border-b border-gray-100 px-5 py-4 transition hover:bg-gray-50 dark:border-neutral-800 dark:hover:bg-neutral-900">
        <span className="block font-bold">{group.title}</span>
        <span className="text-sm text-gray-500">Группа</span>
      </Link>)}
      {!ready ? (
        <div className="py-12 text-center text-sm text-gray-500 dark:text-neutral-400">Загружаем сообщения…</div>
      ) : visible.length ? (
        visible.map(({ user, lastMessage, unread }) => {
          const blocked = blockedUserIds.includes(user.id) || blockedByUserIds.includes(user.id);
          return (
            <Link
              key={user.id}
              href={`/messages/${user.username}`}
              className="flex items-center gap-3 border-b border-gray-100 px-5 py-4 transition hover:bg-gray-50 dark:border-neutral-800 dark:hover:bg-neutral-900"
            >
              <Avatar src={user.image} sizeClass="w-12 h-12" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-3">
                  <span className="truncate font-bold text-black dark:text-white">{user.firstName} {user.lastName}</span>
                  <TimeAgo ts={lastMessage.createdAt} className="shrink-0 text-xs text-gray-400 dark:text-neutral-500" />
                </div>
                <p className="truncate text-sm text-gray-500 dark:text-neutral-400">
                  {blocked ? "Переписка ограничена блокировкой" : lastMessage.fromUserId === currentUser.id ? `Вы: ${messagePreview(lastMessage)}` : messagePreview(lastMessage)}
                </p>
              </div>
              {unread > 0 && <span aria-label={`${unread} непрочитанных`}
                className="rounded-full bg-purple-700 px-2 py-0.5 text-xs font-bold text-white">{unread}</span>}
            </Link>
          );
        })
      ) : groups.some(group => group.title.toLowerCase().includes(needle)) ? null : needle ? (
        <p role="status" className="p-8 text-center text-sm text-gray-500">Чаты не найдены.</p>
      ) : (
        <div className="px-5 py-14 text-center">
          <p className="mb-4 text-sm text-gray-500 dark:text-neutral-400">Пока нет переписок. Откройте профиль пользователя и нажмите «Написать».</p>
          <Link href="/following" className="inline-block rounded-full bg-black px-5 py-2 text-sm font-bold text-white dark:bg-white dark:text-black">
            Найти пользователей
          </Link>
        </div>
      )}
      </>}
    </div>
  );
}
