"use client";
import React, { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AppContext, CHAT_REACTIONS, MESSAGE_EDIT_WINDOW_MS, isInConversation, messagePreview, type ChatMessage } from "@/context/AppContext";
import ChatAttachment from "@/components/ChatAttachment";
import { uploadSocialFile } from "@/lib/socialMedia";
import { loadDraftMedia, saveDraftMedia, type FileAttachment } from "@/lib/mediaStore";
import ChatNotificationSettings from "@/components/ChatNotificationSettings";
import Avatar from "@/components/Avatar";
import BackBar from "@/components/BackBar";
import TimeAgo from "@/components/TimeAgo";
import { useMessageAnchor, useScrollToMessage } from "@/lib/useMessageAnchor";
import { messenger } from "@/lib/messenger";
import VoiceMessage, { VoicePreview } from "@/components/VoiceMessage";
import { useChatCall } from "@/components/ChatCalls";
import { cardClass, inputClass, primaryBtn } from "@/lib/ui";

export default function ConversationPage() {
  const { username: routeUsername } = useParams<{ username: string }>();
  const username = routeUsername?.toLowerCase() ?? "";
  const {currentUser} = useContext(AppContext);
  return <Conversation key={`${currentUser.id}:${username}`} username={username} />;
}

function Conversation({ username }: { username: string }) {
  const { ready, currentUser, users, messages, blockedUserIds, blockedByUserIds, sendMessage, editMessage, deleteMessage, reactToMessage, readConversation } = useContext(AppContext);
  const anchor = useMessageAnchor();
  const [text, setText] = useState("");
  const [chatStatus, setChatStatus] = useState<{ pinnedId: number | null; typing: boolean; allowed: boolean; outgoing: string | null; incoming: string | null }>();
  const [requestPending,setRequestPending] = useState(false);
  const [requestError,setRequestError] = useState("");
  const nearBottom = useRef(true);
  const restoredScroll = useRef(false);
  const [firstUnread, setFirstUnread] = useState<number>();
  const [gallery, setGallery] = useState(false);
  const [forwardPeer, setForwardPeer] = useState("");
  const [forwarding, setForwarding] = useState(false);
  const [menuError, setMenuError] = useState("");
  const lastTyping = useRef(0);
  const menuBusy = useRef(false);
  const gesture = useRef<{ x: number; y: number; timer: number }>(null);
  const startCall = useChatCall();
  const [files, setFiles] = useState<File[]>([]);
  const [draftLoaded,setDraftLoaded] = useState(false);
  const [draftError,setDraftError] = useState("");
  const [failed,setFailed] = useState(false);
  const [progress,setProgress] = useState<number[]>([]);
  const uploadRun = useRef<AbortController>(null);
  const uploaded = useRef(new WeakMap<File,FileAttachment>());
  const sendKey = useRef<string>(undefined);
  const draftKey = `chat:${currentUser.id}:${username}`;
  useEffect(() => {
    if (!ready || !currentUser.id) return;
    let active = true;
    async function restore() {
      try {
        const existing = JSON.parse(localStorage.getItem(draftKey) ?? "{}");
        if (active && typeof existing.text === "string") setText(existing.text);
        if (active && typeof existing.key === "string") {
          sendKey.current = existing.key;
          setFailed(true);
        }
        const media = await loadDraftMedia(draftKey);
        if (active) setFiles(media);
      } catch {
        if (active) setDraftError("Не удалось открыть черновик.");
      } finally { if (active) setDraftLoaded(true); }
    }
    void restore();
    return () => { active = false; uploadRun.current?.abort(); };
  },[ready,currentUser.id,draftKey]);
  useEffect(() => {
    if (!draftLoaded) return;
    let active = true;
    void saveDraftMedia(draftKey,files).catch(() => { if (active) setDraftError("Не удалось сохранить вложения черновика."); });
    return () => { active = false; };
  },[draftKey,draftLoaded,files]);
  const remember = (value: string) => {
    try {
      if (!value && !sendKey.current) localStorage.removeItem(draftKey);
      else localStorage.setItem(draftKey,JSON.stringify({text:value,key:sendKey.current}));
    } catch {
      setDraftError("Не удалось сохранить текст черновика.");
    }
  };
  const changeFiles = (changes: (previous: File[]) => File[]) => {
    sendKey.current = undefined;
    remember(text);
    setFailed(false);
    setProgress([]);
    setFiles(changes);
  };
  const [fileError, setFileError] = useState("");
  const sending = useRef(false);
  const [pending, setPending] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const searchToggleRef = useRef<HTMLButtonElement>(null);
  const [now, setNow] = useState(0);
  const [query, setQuery] = useState("");
  const [replyTo, setReplyTo] = useState<ChatMessage>();
  const [editing, setEditing] = useState<ChatMessage>();
  const [editedText, setEditedText] = useState("");
  const [actionId, setActionId] = useState<number>();
  const messageDialog = useRef<HTMLDialogElement>(null);
  const messageAnchor = useRef<HTMLElement>(null);
  const historyRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const recipient = Object.values(users).find((user) => user.username.toLowerCase() === username);
  const conversation = useMemo(
    () =>
      recipient
        ? messages
            .filter((message) => isInConversation(message, currentUser.id, recipient.id))
            .sort((a, b) => a.createdAt - b.createdAt)
        : [],
    [currentUser.id, messages, recipient]
  );
  useScrollToMessage(anchor,conversation.some(message => message.id === anchor));
  const blockedByMe = recipient ? blockedUserIds.includes(recipient.id) : false;
  const blockedMe = recipient ? blockedByUserIds.includes(recipient.id) : false;
  const blocked = blockedByMe || blockedMe;

  const firstUnreadMessage = conversation.find((message) => message.toUserId === currentUser.id && !message.readAt)?.id;
  const unread = conversation.findLast((message) => message.toUserId === currentUser.id && !message.readAt)?.id;
  const recipientId = recipient?.id;
  const jump = (id: number, animate = true) => {
    const target = document.getElementById(`chat-message-${id}`);
    if (!target) return false;
    target.scrollIntoView({ block: "nearest", behavior: animate && !window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "instant" });
    return true;
  };
  useLayoutEffect(() => {
    const history = historyRef.current;
    if (query || anchor || !history) return;
    if (!restoredScroll.current) {
      restoredScroll.current = true;
      let previous: string | null = null;
      try { previous = sessionStorage.getItem(`${draftKey}:scroll`); } catch {}
      if (previous !== null && Number.isFinite(Number(previous))) {
        history.scrollTop = Number(previous);
        nearBottom.current = history.scrollHeight-history.scrollTop-history.clientHeight < 80;
        return;
      }
      if (firstUnreadMessage && jump(firstUnreadMessage,false)) return;
    }
    if (nearBottom.current) history.scrollTop = history.scrollHeight;
  }, [anchor, conversation.length, draftKey, firstUnreadMessage, query]);

  useEffect(() => {
    if (!recipientId || !unread) return;
    const mark = () => {
      if (document.hidden) return;
      setFirstUnread(previous => previous ?? firstUnreadMessage);
      readConversation(recipientId);
    };
    const timer = window.setTimeout(mark, 100);
    document.addEventListener("visibilitychange", mark);
    return () => { window.clearTimeout(timer); document.removeEventListener("visibilitychange", mark); };
  }, [recipientId, readConversation, unread, firstUnreadMessage]);

  useEffect(() => {
    if (!recipientId || blocked) return;
    const controller = new AbortController();
    const refresh = () => {
      if (!document.hidden) void messenger<NonNullable<typeof chatStatus>>(`?peer=${recipientId}`, undefined, controller.signal)
        .then(setChatStatus).catch(() => {});
    };
    refresh();
    const event = (message: Event) => {
      if ((message as CustomEvent<{peer?:number}>).detail.peer === recipientId) refresh();
    };
    const timer = window.setInterval(refresh, 2200);
    window.addEventListener("secretspace-chat",event);
    return () => { controller.abort(); window.clearInterval(timer); window.removeEventListener("secretspace-chat",event); };
  }, [recipientId, blocked]);

  useEffect(() => () => window.clearTimeout(gesture.current?.timer), []);

  const actionMessage = conversation.find((message) => message.id === actionId);
  const hasActionMessage = Boolean(actionMessage);
  useLayoutEffect(() => {
    const dialog = messageDialog.current;
    const anchor = messageAnchor.current;
    if (!dialog) return;
    if (!hasActionMessage || !anchor) {
      if (dialog.open) dialog.close();
      return;
    }

    if (!dialog.open) dialog.showModal();
    const position = () => {
      const margin = 12;
      const gap = 8;
      const bubble = anchor.getBoundingClientRect();
      const viewportWidth = document.documentElement.clientWidth;
      const viewportHeight = document.documentElement.clientHeight;
      const width = dialog.offsetWidth;
      const height = dialog.offsetHeight;
      const outgoing = anchor.dataset.messageBubble === "outgoing";
      const below = viewportHeight - bubble.bottom - gap - margin;
      const above = bubble.top - gap - margin;
      const opensAbove = below < height && above > below;
      const left = outgoing ? bubble.right - width : bubble.left;
      const top = opensAbove ? bubble.top - gap - height : bubble.bottom + gap;

      dialog.style.left = `${Math.max(margin, Math.min(left, viewportWidth - width - margin))}px`;
      dialog.style.top = `${Math.max(margin, Math.min(top, viewportHeight - height - margin))}px`;
      dialog.style.transformOrigin = `${outgoing ? "right" : "left"} ${opensAbove ? "bottom" : "top"}`;
      dialog.dataset.placement = opensAbove ? "above" : "below";
    };
    position();

    const observer = new ResizeObserver(position);
    observer.observe(dialog);
    observer.observe(anchor);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position);
    };
  }, [actionId, hasActionMessage]);

  const closeActions = () => {
    messageDialog.current?.close();
    setActionId(undefined);
    setForwarding(false);
    setForwardPeer("");
    setMenuError("");
  };
  const openActions = (id: number, anchor: HTMLElement | null, openedAt: number) => {
    messageAnchor.current = anchor;
    setNow(openedAt);
    setActionId(id);
  };
  const replyToMessage = (message: ChatMessage) => {
    setEditing(undefined);
    sendKey.current = undefined;
    remember(text);
    setReplyTo(message);
    closeActions();
    composerRef.current?.focus();
  };
  const actionDeadline = actionMessage ? actionMessage.createdAt + MESSAGE_EDIT_WINDOW_MS : 0;
  const editDeadline = editing ? editing.createdAt + MESSAGE_EDIT_WINDOW_MS : 0;
  const editExpired = !!editing && now >= editDeadline;

  useEffect(() => {
    const nextDeadline = Math.min(
      actionDeadline > now ? actionDeadline : Infinity,
      editDeadline > now ? editDeadline : Infinity
    );
    if (!Number.isFinite(nextDeadline)) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, nextDeadline - Date.now()));
    return () => window.clearTimeout(timer);
  }, [actionDeadline, editDeadline, now]);

  useEffect(() => {
    if (searchOpen) searchRef.current?.focus({ preventScroll: true });
  }, [searchOpen]);

  if (!ready) {
    return <div className={`${cardClass} p-10 text-center text-gray-500 dark:text-neutral-400`}>Загружаем переписку…</div>;
  }

  if (!recipient || recipient.id === currentUser.id) {
    return (
      <div className={`${cardClass} p-10 text-center`}>
        <h1 className="mb-2 text-xl font-black text-black dark:text-white">Пользователь не найден</h1>
        <Link href="/messages" className="text-sm font-bold text-purple-600 hover:underline dark:text-purple-400">К сообщениям</Link>
      </div>
    );
  }

  const changeRequest = async (accept?: boolean) => {
    setRequestPending(true);
    setRequestError("");
    try {
      await messenger("", {action:accept === undefined ? "requestChat" : "decideChat",peer:recipient.id,accept});
      setChatStatus(await messenger<NonNullable<typeof chatStatus>>(`?peer=${recipient.id}`));
    } catch (error) {
      setRequestError(error instanceof Error ? error.message : "Не удалось обновить запрос.");
    } finally { setRequestPending(false); }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (sending.current || !draftLoaded || !chatStatus?.allowed) return;
    sending.current = true;
    setPending(true);
    setFileError("");
    try {
      if (editing) {
        if (await editMessage(editing.id, editedText)) setEditing(undefined);
        return;
      }
      const controller = new AbortController();
      uploadRun.current = controller;
      sendKey.current ??= crypto.randomUUID();
      remember(text);
      const attachments: FileAttachment[] = [];
      setProgress(files.map(file => uploaded.current.has(file) ? 100 : 0));
      for (const [index,file] of files.entries()) {
        let attachment = uploaded.current.get(file);
        if (!attachment) {
          attachment = await uploadSocialFile(file,controller.signal,percent =>
            setProgress(previous => previous.map((value,i) => i === index ? percent : value)));
          uploaded.current.set(file,attachment);
          setProgress(previous => previous.map((value,i) => i === index ? 100 : value));
        }
        attachments.push(attachment);
      }
      if (!await sendMessage(recipient.id, text, replyTo?.id, attachments, sendKey.current)) {
        setFailed(true);
        return;
      }
      sendKey.current = undefined;
      remember("");
      setText("");
      setReplyTo(undefined);
      setFiles([]);
      setFailed(false);
      setProgress([]);
      void messenger("", { action: "typing", peer: recipient.id, active: false }).catch(() => {});
    } catch (error) {
      setFailed(true);
      setFileError(error instanceof Error ? error.message : "Не удалось сохранить вложения.");
    } finally {
      uploadRun.current = null;
      sending.current = false;
      setPending(false);
    }
  };

  const needle = query.trim().toLowerCase();
  const visible = needle ? conversation.filter((message) => [message.text, ...(message.attachments ?? []).map(({ name }) => name)].some((value) => value.toLowerCase().includes(needle))) : conversation;
  const messagesById = new Map(conversation.map((message) => [message.id, message]));
  const pinned = chatStatus?.pinnedId ? messagesById.get(chatStatus.pinnedId) : undefined;
  const jumpTo = (id: number) => {
    if (jump(id)) return;
    setQuery("");
    requestAnimationFrame(() => requestAnimationFrame(() => jump(id)));
  };
  const action = async (body: Record<string, unknown>) => {
    if (menuBusy.current) return false;
    menuBusy.current = true;
    setMenuError("");
    try {
      await messenger("", body);
      closeActions();
      return true;
    } catch (cause) {
      setMenuError(cause instanceof Error ? cause.message : "Действие недоступно.");
      return false;
    } finally { menuBusy.current = false; }
  };

  return (
    <div className={cardClass}>
      <BackBar label="Сообщения" fallback="/messages">
        {!blocked && <div className="flex flex-wrap justify-end gap-2 text-xs">
          <button type="button" disabled={!chatStatus?.allowed} onClick={() => startCall(recipient.id, recipient.username, false)}>Аудиозвонок</button>
          <button type="button" disabled={!chatStatus?.allowed} onClick={() => startCall(recipient.id, recipient.username, true)}>Видеозвонок</button>
        </div>}
      </BackBar>
      <div className="flex items-center justify-between gap-3 border-b border-gray-200 px-5 py-4 dark:border-neutral-800">
        <Link
          href={`/u/${recipient.username}`}
          className="group flex w-fit max-w-full items-center gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-violet-500"
        >
          <span aria-hidden="true">
            <Avatar src={recipient.image} alt="" sizeClass="w-10 h-10" />
          </span>
          <span className="min-w-0">
            <span className="block truncate font-bold text-black group-hover:underline dark:text-white">
              {recipient.firstName} {recipient.lastName}
            </span>
            <span className="block truncate text-sm text-gray-500 group-hover:underline dark:text-neutral-400">
              @{recipient.username}
            </span>
            {!blocked && chatStatus?.typing && <span role="status" className="block text-xs text-purple-700 dark:text-purple-300">печатает…</span>}
          </span>
        </Link>
        <button type="button" aria-expanded={gallery} onClick={() => setGallery(!gallery)} className="text-xs font-semibold">Медиа и файлы</button>
        <button ref={searchToggleRef} type="button" aria-label="Поиск в переписке"
          aria-expanded={searchOpen} aria-controls="conversation-search"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-gray-600 hover:bg-gray-100 aria-expanded:text-violet-600 dark:text-gray-300 dark:hover:bg-neutral-800 dark:aria-expanded:text-violet-400"
          onClick={() => {
            if (searchOpen) setQuery("");
            setSearchOpen(!searchOpen);
          }}>
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-4-4" />
          </svg>
        </button>
      </div>

      <div id="conversation-search" inert={!searchOpen} data-open={searchOpen} className="chat-disclosure">
        <div className="chat-disclosure-inner">
          <div className="px-4 pt-3">
            <input ref={searchRef} type="search" value={query} onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Escape") return;
                event.preventDefault();
                setSearchOpen(false);
                setQuery("");
                searchToggleRef.current?.focus();
              }}
              aria-label="Поиск в переписке" placeholder="Поиск в переписке" className={`${inputClass} text-sm`} />
          </div>
        </div>
      </div>
      {!blocked && <div className="px-4 pt-2"><ChatNotificationSettings scope="peer" target={recipient.id} /></div>}
      <div className="flex flex-wrap gap-3 px-4 text-xs font-semibold">
        {pinned && <button type="button" className="max-w-full truncate py-2 text-purple-700 dark:text-purple-300"
          onClick={() => jumpTo(pinned.id)}>Закреплено · {messagePreview(pinned)}</button>}
        {firstUnread && messagesById.has(firstUnread) && <button type="button" className="py-2"
          onClick={() => jumpTo(firstUnread)}>К непрочитанным</button>}
      </div>
      {gallery && <section aria-label="Медиа и файлы переписки" className="surface-enter max-h-72 space-y-3 overflow-y-auto border-b border-gray-200 p-4 dark:border-neutral-800">
        {conversation.some(message => message.attachments?.length)
          ? <ul className="grid grid-cols-2 gap-3">{conversation.flatMap(message => (message.attachments ?? []).map(file =>
            <li key={`${message.id}:${file.id}`} className="min-w-0"><ChatAttachment file={file} /></li>))}</ul>
          : <p className="text-sm text-gray-500">Вложений пока нет.</p>}
      </section>}
      <div ref={historyRef} onScroll={event => {
        if (query || anchor) return;
        const {scrollHeight,scrollTop,clientHeight} = event.currentTarget;
        nearBottom.current = scrollHeight-scrollTop-clientHeight<80;
        try {
          if (nearBottom.current) sessionStorage.removeItem(`${draftKey}:scroll`);
          else sessionStorage.setItem(`${draftKey}:scroll`,String(scrollTop));
        } catch {}
      }} className="flex max-h-[60vh] min-h-[35vh] flex-col gap-3 overflow-y-auto p-5">
        {conversation.length === 0 && (
          <p className="m-auto text-center text-sm text-gray-500 dark:text-neutral-400">
            Начните переписку с @
            {recipient.username}.
          </p>
        )}
        {needle && !visible.length && conversation.length > 0 && (
          <p role="status" className="m-auto text-sm text-gray-500">Сообщения не найдены.</p>
        )}
        {visible.map((message) => {
          const quote = message.replyToId == null ? undefined : messagesById.get(message.replyToId);
          const reactions = Object.values(message.reactions ?? {});
          const own = message.fromUserId === currentUser.id;
          return (
            <div id={`chat-message-${message.id}`} data-search-hit={message.id === anchor} key={message.id} className={`flex ${own ? "justify-end" : "justify-start"}`}>
              <div data-message-bubble={own ? "outgoing" : "incoming"}
                onContextMenu={event => {
                  if (blocked && !own) return;
                  if ((event.target as HTMLElement).closest("a,button,video,audio")) return;
                  event.preventDefault();
                  openActions(message.id, event.currentTarget, Date.now());
                }}
                onTouchStart={event => {
                  if (blocked && !own || event.touches.length !== 1 || (event.target as HTMLElement).closest("a,button,audio,video")) return;
                  const touch = event.touches[0];
                  const anchor = event.currentTarget;
                  window.clearTimeout(gesture.current?.timer);
                  gesture.current = {
                    x: touch.clientX, y: touch.clientY,
                    timer: window.setTimeout(() => {
                      gesture.current = null;
                      openActions(message.id, anchor, Date.now());
                    }, 480),
                  };
                }}
                onTouchMove={event => {
                  const start = gesture.current;
                  const touch = event.touches[0];
                  if (!start || !touch) return;
                  const dx = touch.clientX-start.x;
                  const dy = touch.clientY-start.y;
                  if (Math.hypot(dx,dy)>12) window.clearTimeout(start.timer);
                  if (!blocked && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
                    event.currentTarget.style.translate = dx > 0 && Math.abs(dy) < 30 ? `${Math.min(dx * .55, 40)}px 0` : "";
                  }
                }}
                onTouchEnd={event => {
                  event.currentTarget.style.translate = "";
                  const start = gesture.current;
                  window.clearTimeout(start?.timer);
                  gesture.current = null;
                  const touch = event.changedTouches[0];
                  if (!blocked && start && touch && touch.clientX-start.x>55 && Math.abs(touch.clientY-start.y)<30) replyToMessage(message);
                }}
                onTouchCancel={event => {
                  event.currentTarget.style.translate = "";
                  window.clearTimeout(gesture.current?.timer);
                  gesture.current = null;
                }}
                className={`max-w-[85%] touch-pan-y rounded-2xl px-4 py-2.5 motion-safe:transition-[translate] motion-safe:duration-150 ${
                own
                  ? "rounded-br-md bg-purple-600 text-white"
                  : "rounded-bl-md bg-gray-100 text-gray-900 dark:bg-neutral-800 dark:text-gray-100"
              }`}>
                {message.forwarded && <p className="mb-1 text-xs opacity-75">Пересланное сообщение</p>}
                {message.replyToId != null && (
                  <blockquote className="mb-2 truncate border-l-2 border-current pl-2 text-xs opacity-80">
                    {quote ? <button type="button" className="block max-w-full truncate hover:underline" onClick={() => jumpTo(quote.id)}>{messagePreview(quote)}</button> : "Сообщение удалено"}
                  </blockquote>
                )}
                {message.text && <p className="whitespace-pre-wrap break-words text-sm">{message.text}</p>}
                {!!message.attachments?.length && <div className="mt-1 grid gap-2">
                  {message.attachments.map((file) => <ChatAttachment key={file.id} file={file} />)}
                </div>}
                <div className="mt-1 flex flex-wrap items-center justify-end gap-2 text-[11px]">
                  {CHAT_REACTIONS.filter((reaction) => reactions.includes(reaction)).map((reaction) => (
                    <span key={reaction}>{reaction} {reactions.filter((value) => value === reaction).length}</span>
                  ))}
                  {message.editedAt && <span>Изменено</span>}
                  <TimeAgo ts={message.createdAt} />
                  {message.fromUserId === currentUser.id && <span>{message.readAt ? "Прочитано" : "Отправлено"}</span>}
                  {(!blocked || own) && <button type="button" className="rounded px-1 text-base leading-none"
                    aria-label="Действия с сообщением" aria-haspopup="dialog" aria-expanded={actionId === message.id} aria-controls="message-actions"
                    onClick={event => openActions(message.id, event.currentTarget.closest("[data-message-bubble]"), Date.now())}>⋯</button>}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <dialog ref={messageDialog} id="message-actions" aria-label="Действия с выбранным сообщением"
        onCancel={(event) => { event.preventDefault(); closeActions(); }}
        onClick={(event) => { if (event.target === event.currentTarget) closeActions(); }}
        className="message-actions-dialog fixed inset-auto m-0 max-h-[calc(100dvh-24px)] w-[min(24rem,calc(100%-2rem))] overflow-auto rounded-2xl border border-gray-200 bg-white p-0 text-gray-900 shadow-xl dark:border-neutral-700 dark:bg-neutral-900 dark:text-gray-100">
        {actionMessage && <div className="space-y-3 p-4">
          <div className={`rounded-2xl p-3 text-sm ${actionMessage.fromUserId === currentUser.id ? "bg-purple-600 text-white" : "bg-gray-100 dark:bg-neutral-800"}`}>
            <p className="whitespace-pre-wrap break-words">{actionMessage.text || messagePreview(actionMessage)}</p>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            {!blocked && <>
              <button type="button" onClick={() => replyToMessage(actionMessage)}>Ответить</button>
              <button type="button" onClick={async () => {
                try { await navigator.clipboard.writeText(actionMessage.text); closeActions(); }
                catch { setMenuError("Браузер не разрешил копирование."); }
              }} disabled={!actionMessage.text}>Копировать</button>
              <button type="button" onClick={() => setForwarding(!forwarding)}>Переслать</button>
              <button type="button" onClick={async () => {
                const message = pinned?.id === actionMessage.id ? null : actionMessage.id;
                if (await action({ action: "pin", peer: recipient.id, message }))
                  setChatStatus(previous=>previous ? {...previous,pinnedId:message} : previous);
              }}>{pinned?.id === actionMessage.id ? "Открепить" : "Закрепить"}</button>
              {CHAT_REACTIONS.map((reaction) => (
                <button className="grid size-9 place-items-center rounded-lg text-xl hover:bg-purple-500/15" key={reaction} type="button" aria-label={`Реакция ${reaction}`}
                  aria-pressed={actionMessage.reactions?.[currentUser.id] === reaction}
                  onClick={() => reactToMessage(actionMessage.id, reaction)}>{reaction}</button>
              ))}
            </>}
            {actionMessage.fromUserId === currentUser.id && <>
              {!blocked && now < actionDeadline && <button type="button" onClick={() => {
                const clickedAt = Date.now();
                setNow(clickedAt);
                if (clickedAt >= actionDeadline) return;
                setEditing(actionMessage); setEditedText(actionMessage.text); closeActions(); composerRef.current?.focus();
              }}>Редактировать</button>}
              <button type="button" onClick={() => {
                if (!window.confirm("Удалить сообщение?")) return;
                deleteMessage(actionMessage.id);
                if (editing?.id === actionMessage.id) setEditing(undefined);
                if (replyTo?.id === actionMessage.id) setReplyTo(undefined);
                closeActions();
              }}>Удалить</button>
            </>}
          </div>
          {forwarding && <form className="flex flex-wrap gap-2" onSubmit={event => {
            event.preventDefault();
            const target = Object.values(users).find(user => user.username === forwardPeer.trim().replace(/^@/, "").toLowerCase());
            if (!target || target.id === currentUser.id) { setMenuError("Укажите логин получателя."); return; }
            void action({ action: "forward", peer: target.id, message: actionMessage.id });
          }}>
            <input aria-label="Логин получателя" placeholder="@логин" className={inputClass} value={forwardPeer} onChange={event => setForwardPeer(event.target.value)} />
            <button className="font-semibold">Отправить</button>
          </form>}
          {menuError && <p role="alert" className="text-sm text-red-600">{menuError}</p>}
          <button type="button" onClick={closeActions} className="text-sm font-semibold text-gray-600 hover:underline dark:text-gray-300">Закрыть</button>
        </div>}
      </dialog>

      {blocked ? (
        <div className="border-t border-gray-200 p-4 text-center text-sm text-amber-700 dark:border-neutral-800 dark:text-amber-400">
          {blockedByMe
            ? "Вы заблокировали этого пользователя. Разблокируйте его в меню профиля, чтобы продолжить переписку."
            : "Этот пользователь ограничил переписку с вами."}
        </div>
      ) : !chatStatus?.allowed ? (
        <section className="surface-enter grid justify-items-center gap-3 border-t border-gray-200 p-5 text-center text-sm dark:border-neutral-800">
          {!chatStatus ? <p role="status">Проверяем доступ к переписке…</p> : chatStatus.incoming === "pending" ? <>
            <p>@{recipient.username} хочет начать переписку.</p>
            <div className="flex flex-wrap justify-center gap-3">
              <button type="button" disabled={requestPending} className={primaryBtn} onClick={()=>void changeRequest(true)}>Принять</button>
              <button type="button" disabled={requestPending} className="rounded-full border px-4 py-2" onClick={()=>void changeRequest(false)}>Отклонить</button>
            </div>
          </> : chatStatus.outgoing === "pending" ? <p role="status">Запрос отправлен. Сообщения станут доступны после подтверждения.</p>
          : chatStatus.outgoing === "declined" ? <p>Переписка недоступна.</p>
          : chatStatus.incoming === "declined" ? <p>Вы отклонили запрос на переписку.</p>
          : <button type="button" disabled={requestPending} className={primaryBtn} onClick={()=>void changeRequest()}>Запросить переписку</button>}
          {requestError && <p role="alert" className="text-red-600">{requestError}</p>}
        </section>
      ) : (
        <form onSubmit={submit} className="flex flex-wrap items-end gap-3 border-t border-gray-200 p-4 dark:border-neutral-800">
          {(editing || replyTo) && (
            <div className="surface-enter flex w-full items-center justify-between gap-3 text-sm">
              <span className="truncate">{editing ? "Редактирование сообщения" : replyTo && `Ответ: ${messagePreview(replyTo)}`}</span>
              <button type="button" className="font-semibold underline" onClick={() => {
                if (editing) setEditing(undefined);
                else setReplyTo(undefined);
              }}>Отмена</button>
            </div>
          )}
          {editExpired && <p role="status" className="w-full text-sm text-red-600 dark:text-red-400">10 минут с отправки истекли.</p>}
          {draftError && <p role="alert" className="w-full text-xs text-red-600">{draftError}</p>}
          {failed && <p role="status" className="w-full text-sm text-red-600">Не отправлено</p>}
          {fileError && <p role="alert" className="w-full text-sm text-red-600 dark:text-red-400">{fileError}</p>}
          {!editing && files.length > 0 && (
            <ul className="flex w-full flex-wrap gap-2 text-xs">
              {files.map((file, index) => (
                <li key={index} className="flex min-w-0 items-center gap-2 rounded-full border px-3 py-1">
                  {file.name.startsWith("Голосовое сообщение.") ? <VoicePreview file={file} /> : <span className="truncate">{file.name}</span>}
                  {progress[index] !== undefined && <progress aria-label={`Загрузка ${file.name}`} className="w-20 accent-purple-600" value={progress[index]} max={100} />}
                  <button type="button" disabled={pending} aria-label={`Убрать ${file.name}`}
                    onClick={() => changeFiles((previous) => previous.filter((_, at) => at !== index))}>×</button>
                </li>
              ))}
            </ul>
          )}
          {!editing && (
            <label className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border text-xl focus-within:outline-2 focus-within:outline-violet-500">
              <span aria-hidden="true">＋</span>
              <input type="file" multiple disabled={pending || !draftLoaded} aria-label="Прикрепить фото или файлы" className="sr-only"
                onChange={(event) => {
                  const selected = Array.from(event.target.files ?? []);
                  event.target.value = "";
                  if (!selected.length) return;
                  if (files.length + selected.length > 5 || selected.some((file) => file.size > 10 * 1024 * 1024)) {
                    setFileError("Можно прикрепить до 5 файлов по 10 МБ каждый.");
                    return;
                  }
                  setFileError("");
                  changeFiles((previous) => [...previous, ...selected]);
                }} />
            </label>
          )}
          {!editing && <VoiceMessage disabled={pending || !draftLoaded || files.length >= 5}
            onFile={file => changeFiles(previous => previous.length < 5 ? [...previous, file] : previous)}
            onError={setFileError} />}
          <textarea
            ref={composerRef}
            aria-label={editing ? "Редактировать сообщение" : "Напишите сообщение"}
            value={editing ? editedText : text}
            onChange={event => {
              const value = event.target.value;
              if (editing) { setEditedText(value); return; }
              sendKey.current = undefined;
              setFailed(false);
              setText(value);
              remember(value);
              const now = Date.now();
              if (!value || now-lastTyping.current > 2200) {
                lastTyping.current = now;
                void messenger("", { action: "typing", peer: recipient.id, active: !!value.trim() }).catch(() => {});
              }
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
            placeholder="Напишите сообщение…"
            disabled={pending || !draftLoaded || editExpired}
            maxLength={1000}
            rows={2}
            className={`${inputClass} min-h-12 min-w-0 flex-1 resize-none text-sm`}
          />
          <button
            type="submit"
            disabled={pending || !draftLoaded || editExpired || !(editing ? editedText.trim() || editing.attachments?.length : text.trim() || files.length)}
            className="shrink-0 rounded-full bg-black px-5 py-2.5 text-sm font-bold text-white transition disabled:opacity-40 dark:bg-white dark:text-black"
          >
            {pending ? "Отправляем…" : editing ? "Сохранить" : failed ? "Повторить отправку" : "Отправить"}
          </button>
        </form>
      )}
    </div>
  );
}
