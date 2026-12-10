"use client";
import React, { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AppContext, CHAT_REACTIONS, MESSAGE_EDIT_WINDOW_MS, isInConversation, messagePreview, type ChatMessage } from "@/context/AppContext";
import ChatAttachment from "@/components/ChatAttachment";
import { uploadSocialFiles } from "@/lib/socialMedia";
import Avatar from "@/components/Avatar";
import BackBar from "@/components/BackBar";
import TimeAgo from "@/components/TimeAgo";
import { cardClass, inputClass } from "@/lib/ui";

export default function ConversationPage() {
  const { username: routeUsername } = useParams<{ username: string }>();
  const username = routeUsername?.toLowerCase() ?? "";
  return <Conversation key={username} username={username} />;
}

function Conversation({ username }: { username: string }) {
  const { ready, currentUser, users, messages, blockedUserIds, blockedByUserIds, sendMessage, editMessage, deleteMessage, reactToMessage, readConversation } = useContext(AppContext);
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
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
  const blockedByMe = recipient ? blockedUserIds.includes(recipient.id) : false;
  const blockedMe = recipient ? blockedByUserIds.includes(recipient.id) : false;
  const blocked = blockedByMe || blockedMe;

  useEffect(() => {
    const history = historyRef.current;
    if (history && !query) history.scrollTop = history.scrollHeight;
  }, [conversation.length, query]);

  const unread = conversation.filter((message) => message.toUserId === currentUser.id && !message.readAt).at(-1)?.id;
  const recipientId = recipient?.id;
  useEffect(() => {
    if (recipientId && unread) readConversation(recipientId);
  }, [recipientId, readConversation, unread]);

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

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (sending.current) return;
    sending.current = true;
    setPending(true);
    setFileError("");
    try {
      if (editing) {
        setNow(Date.now());
        if (await editMessage(editing.id, editedText)) setEditing(undefined);
        return;
      }
      const attachments = await uploadSocialFiles(files);
      if (await sendMessage(recipient.id, text, replyTo?.id, attachments)) {
        setText("");
        setReplyTo(undefined);
        setFiles([]);
      }
    } catch (error) {
      setFileError(error instanceof Error ? error.message : "Не удалось сохранить вложения.");
    } finally {
      sending.current = false;
      setPending(false);
    }
  };

  const needle = query.trim().toLowerCase();
  const visible = needle ? conversation.filter((message) => [message.text, ...(message.attachments ?? []).map(({ name }) => name)].some((value) => value.toLowerCase().includes(needle))) : conversation;
  const messagesById = new Map(conversation.map((message) => [message.id, message]));

  return (
    <div className={cardClass}>
      <BackBar label="Сообщения" fallback="/messages" />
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
          </span>
        </Link>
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
      <div ref={historyRef} className="flex max-h-[60vh] min-h-[35vh] flex-col gap-3 overflow-y-auto p-5">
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
            <div key={message.id} className={`flex ${own ? "justify-end" : "justify-start"}`}>
              <div data-message-bubble={own ? "outgoing" : "incoming"} className={`max-w-[85%] rounded-2xl px-4 py-2.5 ${
                own
                  ? "rounded-br-md bg-purple-600 text-white"
                  : "rounded-bl-md bg-gray-100 text-gray-900 dark:bg-neutral-800 dark:text-gray-100"
              }`}>
                {message.replyToId != null && (
                  <blockquote className="mb-2 truncate border-l-2 border-current pl-2 text-xs opacity-80">
                    {quote ? messagePreview(quote) : "Сообщение удалено"}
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
                    onClick={(event) => {
                      messageAnchor.current = event.currentTarget.closest<HTMLElement>("[data-message-bubble]");
                      setNow(Date.now());
                      setActionId(message.id);
                    }}>⋯</button>}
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
              <button type="button" onClick={() => {
                setEditing(undefined); setReplyTo(actionMessage); closeActions(); composerRef.current?.focus();
              }}>Ответить</button>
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
          <button type="button" onClick={closeActions} className="text-sm font-semibold text-gray-600 hover:underline dark:text-gray-300">Закрыть</button>
        </div>}
      </dialog>

      {blocked ? (
        <div className="border-t border-gray-200 p-4 text-center text-sm text-amber-700 dark:border-neutral-800 dark:text-amber-400">
          {blockedByMe
            ? "Вы заблокировали этого пользователя. Разблокируйте его в меню профиля, чтобы продолжить переписку."
            : "Этот пользователь ограничил переписку с вами."}
        </div>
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
          {fileError && <p role="alert" className="w-full text-sm text-red-600 dark:text-red-400">{fileError}</p>}
          {!editing && files.length > 0 && (
            <ul className="flex w-full flex-wrap gap-2 text-xs">
              {files.map((file, index) => (
                <li key={index} className="flex min-w-0 items-center gap-2 rounded-full border px-3 py-1">
                  <span className="truncate">{file.name}</span>
                  <button type="button" disabled={pending} aria-label={`Убрать ${file.name}`}
                    onClick={() => setFiles((previous) => previous.filter((_, at) => at !== index))}>×</button>
                </li>
              ))}
            </ul>
          )}
          {!editing && (
            <label className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border text-xl focus-within:outline-2 focus-within:outline-violet-500">
              <span aria-hidden="true">＋</span>
              <input type="file" multiple disabled={pending} aria-label="Прикрепить фото или файлы" className="sr-only"
                onChange={(event) => {
                  const selected = Array.from(event.target.files ?? []);
                  event.target.value = "";
                  if (!selected.length) return;
                  if (files.length + selected.length > 5 || selected.some((file) => file.size > 10 * 1024 * 1024)) {
                    setFileError("Можно прикрепить до 5 файлов по 10 МБ каждый.");
                    return;
                  }
                  setFileError("");
                  setFiles((previous) => [...previous, ...selected]);
                }} />
            </label>
          )}
          <textarea
            ref={composerRef}
            aria-label={editing ? "Редактировать сообщение" : "Напишите сообщение"}
            value={editing ? editedText : text}
            onChange={(event) => editing ? setEditedText(event.target.value) : setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
            placeholder="Напишите сообщение…"
            disabled={pending || editExpired}
            maxLength={1000}
            rows={2}
            className={`${inputClass} min-h-12 min-w-0 flex-1 resize-none text-sm`}
          />
          <button
            type="submit"
            disabled={pending || editExpired || !(editing ? editedText.trim() || editing.attachments?.length : text.trim() || files.length)}
            className="shrink-0 rounded-full bg-black px-5 py-2.5 text-sm font-bold text-white transition disabled:opacity-40 dark:bg-white dark:text-black"
          >
            {pending ? "Отправляем…" : editing ? "Сохранить" : "Отправить"}
          </button>
        </form>
      )}
    </div>
  );
}
