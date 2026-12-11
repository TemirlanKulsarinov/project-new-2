"use client";
import React, { useContext, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AccountReport, AppContext, Report } from "@/context/AppContext";
import { restrictionLabels, type RestrictionKind } from "@/lib/social";
import SearchPicker from "@/components/SearchPicker";
import UserSearchPicker from "@/components/UserSearchPicker";
import AppealsPanel from "@/components/AppealsPanel";
import AccountDeletion from "@/components/AccountDeletion";
import ModerationStats from "@/components/ModerationStats";
import ModerationTrends from "@/components/ModerationTrends";
import PostCard from "@/components/PostCard";
import BackBar from "@/components/BackBar";
import TimeAgo from "@/components/TimeAgo";
import { cardClass, inputClass, primaryBtn } from "@/lib/ui";
import { plural } from "@/lib/format";

// Сводка причин: «Спам или реклама ×2, Другое»
function reasonsSummary(reports: Report[]) {
  const counts = new Map<string, number>();
  reports.forEach((r) => counts.set(r.reason, (counts.get(r.reason) ?? 0) + 1));
  return [...counts.entries()].map(([reason, n]) => (n > 1 ? `${reason} ×${n}` : reason)).join(", ");
}

function accountReasonsSummary(reports: AccountReport[]) {
  const counts = new Map<string, number>();
  reports.forEach((report) => counts.set(report.reason, (counts.get(report.reason) ?? 0) + 1));
  return [...counts.entries()].map(([reason, count]) => (count > 1 ? `${reason} ×${count}` : reason)).join(", ");
}

const decisions: Record<string, string> = {
  approve: "Удаление одобрено", reject: "Удаление отклонено", delete: "Материал удалён", dismiss: "Жалоба отклонена",
};

const tabs = [
  ["reports","Жалобы"],
  ["post-removal","Удаление постов"],
  ["appeals","Апелляции"],
  ["restrictions","Ограничения"],
  ["account-removal","Удаление аккаунтов"],
  ["statistics","Статистика"],
  ["anonymous","Анонимные авторы"],
  ["history","Журнал и снимки"],
] as const;
type Tab = typeof tabs[number][0];

export default function ModerationPanel() {
  const { moderationCases,updateModerationCase,ready, posts, users, accountReports, moderationLog, reportSnapshots, currentUser, isModerator, deletePost, rejectPostDeletion, deleteComment, dismissReports, dismissCommentReports, dismissAccountReports } =
    useContext(AppContext);

  const reasonDialog = useRef<HTMLDialogElement>(null);
  const [decision,setDecision] = useState<{label:string;apply:(reason:string)=>void}>();
  const withReason = (label:string,apply:(reason:string)=>void) => {
    setDecision({label,apply});
    reasonDialog.current?.showModal();
  };
  const [onlyUrgent,setOnlyUrgent] = useState(false);
  const [assignmentFilter,setAssignmentFilter] = useState("all");
  const [reasonFilter,setReasonFilter] = useState("");
  const [queueOrder,setQueueOrder] = useState<"priority"|"oldest">("priority");
  const [tab,setTab] = useState<Tab>("reports");
  useEffect(() => {
    const sync = () => {
      const hash = window.location.hash.slice(1);
      setTab(tabs.find(([id]) => id === hash)?.[0] ?? "reports");
    };
    const initial = window.setTimeout(sync,0);
    window.addEventListener("hashchange",sync);
    return () => {window.clearTimeout(initial);window.removeEventListener("hashchange",sync);};
  },[]);
  const selectTab = (next: Tab) => {
    setTab(next);
    if (window.location.hash !== `#${next}`) window.history.pushState(null,"",`#${next}`);
  };
  if (!ready) {
    return <div className={`${cardClass} p-10 text-center text-gray-500 dark:text-neutral-500`}>Загрузка…</div>;
  }

  if (!isModerator) {
    return (
      <div className={`${cardClass} p-10 text-center`}>
        <h1 className="text-xl font-black text-black dark:text-white mb-2">Нет доступа</h1>
        <p className="text-sm text-gray-500 dark:text-neutral-400 mb-6">Панель модерации доступна только модераторам сайта.</p>
        <Link href="/" className="inline-block bg-black dark:bg-white text-white dark:text-black px-6 py-2 rounded-full text-sm font-bold">
          Вернуться в ленту
        </Link>
      </div>
    );
  }

  const deletionRequests = posts.filter((post) => post.deletionRequested);
  const pendingPosts = posts.filter(post => post.reports.length > 0);
  const pendingComments = posts.flatMap(post => post.comments.filter(comment => comment.reports.length > 0).map(comment => ({post,comment})));
  const pendingAccounts = [...new Set(accountReports.map(report => report.targetUserId))]
    .map(userId => ({userId,reports:accountReports.filter(report => report.targetUserId === userId)}));
  const reasons = [...new Set([
    ...pendingPosts.flatMap(post => post.reports),
    ...pendingComments.flatMap(({comment}) => comment.reports),
    ...accountReports,
  ].map(report => report.reason))].sort((a,b) => a.localeCompare(b,"ru"));
  type QueueReport = {reason:string;createdAt:number};
  const waitingSince = (reports: QueueReport[]) => Math.min(...reports.map(report => report.createdAt));
  const cases = new Map(moderationCases.map(item=>[`${item.kind}:${item.targetId}`,item]));
  const moderators = Object.values(users).filter(user=>user.role==="moderator");
  type Kind = "post"|"comment"|"account";
  const queueItem = (kind:Kind,targetId:number) => cases.get(`${kind}:${targetId}`);
  const include = (reports: QueueReport[],kind:Kind,targetId:number) => {
    const item = queueItem(kind,targetId);
    const assigneeId = item?.assigneeId;
    return (!reasonFilter || reports.some(report=>report.reason===reasonFilter))
      && (!onlyUrgent || item?.urgent)
      && (assignmentFilter==="all" || (assignmentFilter==="mine" ? assigneeId===currentUser.id : !assigneeId));
  };
  const sort = (a: QueueReport[],b: QueueReport[],kind:Kind,first:number,second:number) =>
    Number(Boolean(queueItem(kind,second)?.urgent))-Number(Boolean(queueItem(kind,first)?.urgent)) ||
    (queueOrder === "priority" ? b.length-a.length : 0) || waitingSince(a)-waitingSince(b);
  const reportedPosts = pendingPosts.filter(post=>include(post.reports,"post",post.id)).sort((a,b)=>sort(a.reports,b.reports,"post",a.id,b.id));
  const reportedComments = pendingComments.filter(({comment})=>include(comment.reports,"comment",comment.id))
    .sort((a,b)=>sort(a.comment.reports,b.comment.reports,"comment",a.comment.id,b.comment.id));
  const reportedAccounts = pendingAccounts.filter(item=>include(item.reports,"account",item.userId))
    .sort((a,b)=>sort(a.reports,b.reports,"account",a.userId,b.userId));
  const caseControls = (kind:Kind,targetId:number) => {
    const item = queueItem(kind,targetId);
    const assigneeId = item?.assigneeId ?? null;
    const locked = assigneeId !== null && assigneeId !== currentUser.id && moderators.some(mod=>mod.id===assigneeId);
    return <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
      {item?.urgent && <span className="rounded-full bg-red-100 px-2.5 py-1 font-bold text-red-800 dark:bg-red-950 dark:text-red-200">Срочная</span>}
      {locked ? <span>Рассматривает @{users[assigneeId]?.username}</span> : <>
        <SearchPicker label="Ответственный" placeholder="Найти модератора" value={assigneeId}
          options={moderators.map(mod=>({value:mod.id,label:`@${mod.username}`}))} clearLabel="Снять назначение"
          onChange={value=>void updateModerationCase(kind,targetId,{assigneeId:value})} />
        {!assigneeId && <button type="button" className="rounded-full border px-3 py-2 font-semibold"
          onClick={()=>void updateModerationCase(kind,targetId,{assigneeId:currentUser.id})}>Взять в работу</button>}
        <button type="button" aria-pressed={Boolean(item?.urgent)} className="rounded-full border px-3 py-2 font-semibold"
          onClick={()=>void updateModerationCase(kind,targetId,{urgent:!item?.urgent})}>{item?.urgent ? "Снять срочность" : "Отметить срочной"}</button>
      </>}
    </div>;
  };
  const anonymous = posts.filter((p) => p.isAnonymous);

  const stats = [
    { label: "Всего постов", value: posts.length },
    { label: "Скрытых авторов", value: anonymous.length },
    { label: "Постов с жалобами", value: pendingPosts.length },
    { label: "Комментариев с жалобами", value: pendingComments.length },
    { label: "Профилей с жалобами", value: pendingAccounts.length },
  ];

  const names = (reports: Report[]) => reports.map((r) => `@${users[r.userId]?.username ?? "?"}`).join(", ");
  const accountReportNames = (reports: AccountReport[]) =>
    reports.map((report) => `@${users[report.reporterId]?.username ?? "?"}`).join(", ");

  return (
    <div className={cardClass}>
      <BackBar label="В ленту" />

      <div className="p-5 border-b border-gray-200 dark:border-neutral-800">
        <h1 className="text-2xl font-black text-black dark:text-white mb-1">Панель модерации</h1>
        <p className="text-sm text-gray-500 dark:text-neutral-400 mb-4">
          Здесь видны жалобы пользователей и настоящие авторы анонимных постов. Эти данные недоступны остальным.
        </p>
      </div>
      <div role="tablist" aria-label="Разделы модерации"
        className="z-20 grid sm:sticky sm:top-[7.5rem] grid-cols-2 gap-1.5 border-b border-purple-200/70 bg-white/90 p-3 backdrop-blur-lg sm:grid-cols-4 dark:border-neutral-800 dark:bg-neutral-950/95">
        {tabs.map(([id,label],index) => {
          const selected = id === tab;
          const count = id === "reports" ? pendingPosts.length + pendingComments.length + pendingAccounts.length :
            id === "post-removal" ? deletionRequests.length : 0;
          return <button key={id} type="button" role="tab" id={`moderation-tab-${id}`} aria-selected={selected}
            aria-controls={`moderation-panel-${id}`} tabIndex={selected ? 0 : -1} onClick={() => selectTab(id)}
            onKeyDown={event => {
              const offset = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
              const nextIndex = event.key === "Home" ? 0 : event.key === "End" ? tabs.length-1 : (index+offset+tabs.length)%tabs.length;
              if (nextIndex === index) return;
              event.preventDefault();
              const next = tabs[nextIndex][0];
              selectTab(next);
              document.getElementById(`moderation-tab-${next}`)?.focus({preventScroll:true});
            }}
            className="flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-sm font-semibold leading-tight text-gray-700 transition-colors hover:bg-purple-50 focus-visible:outline-2 focus-visible:outline-purple-500 aria-selected:bg-purple-100 aria-selected:text-purple-900 dark:text-gray-200 dark:hover:bg-neutral-800 dark:aria-selected:bg-purple-950 dark:aria-selected:text-purple-200">
            <span>{label}</span>
            {count > 0 && <span className="shrink-0 rounded-full bg-white/75 px-1.5 py-0.5 text-xs dark:bg-white/10">{count}</span>}
          </button>;
        })}
      </div>
      <div id="moderation-panel-reports" role="tabpanel" aria-labelledby="moderation-tab-reports" hidden={tab !== "reports"} tabIndex={0}>
        {tab === "reports" && <div className="surface-enter">
          <div className="border-b border-gray-200 p-5 dark:border-neutral-800">
            <div className="flex flex-wrap gap-3 text-sm">
              <SearchPicker label="Причина жалобы" placeholder="Поиск по причинам" value={reasonFilter || null}
                onChange={value => setReasonFilter(value ?? "")} options={reasons.map(reason => ({value:reason,label:reason}))}
                clearLabel="Все причины" />
              <label className="grid gap-1">Порядок очереди
                <select value={queueOrder} onChange={event => setQueueOrder(event.target.value as typeof queueOrder)} className="rounded-lg border px-2 py-1 dark:bg-neutral-900">
                  <option value="priority">Больше жалоб</option><option value="oldest">Дольше ждут</option>
                </select>
              </label>
              <label className="grid gap-1">Ответственный
                <select value={assignmentFilter} onChange={event=>setAssignmentFilter(event.target.value)} className="rounded-lg border px-2 py-1 dark:bg-neutral-900">
                  <option value="all">Все</option><option value="mine">Мои</option><option value="unassigned">Без назначения</option>
                </select>
              </label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={onlyUrgent} onChange={event=>setOnlyUrgent(event.target.checked)} />Только срочные</label>
            </div>
          </div>
          {/* Жалобы на посты */}
          <h2 className="text-lg font-bold p-5 border-b border-gray-200 dark:border-neutral-800 text-black dark:text-white">
            Жалобы на посты
          </h2>
          {reportedPosts.length === 0 ? (
            <p className="text-center text-gray-500 dark:text-neutral-500 py-10 text-sm">Жалоб на посты нет.</p>
          ) : (
            reportedPosts.map((post) => (
              <div key={post.id} className="border-b border-gray-200 dark:border-neutral-800">
                <PostCard post={post} review />
                <div className="px-5 pb-4 -mt-1 bg-white dark:bg-black">
                  <p className="text-sm text-gray-600 dark:text-neutral-400">
                    {post.reports.length} {plural(post.reports.length, ["жалоба", "жалобы", "жалоб"])}: {reasonsSummary(post.reports)}
                  </p>
                  <p className="text-xs text-gray-400 dark:text-neutral-500 mt-0.5">От {names(post.reports)} · Первая жалоба <TimeAgo ts={waitingSince(post.reports)} /></p>
                  {caseControls("post",post.id)}
                  <div className="flex gap-2 mt-3 justify-end">
                    <button
                      onClick={() => withReason("Почему оставляете пост?", (reason) => dismissReports(post.id,reason))}
                      className="text-sm font-semibold px-4 py-1.5 rounded-full border border-gray-300 dark:border-neutral-700 text-gray-800 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-neutral-800"
                    >
                      Оставить пост
                    </button>
                    <button
                      onClick={() => withReason("Причина удаления поста", (reason) => void deletePost(post.id,reason))}
                      className="text-sm font-bold px-4 py-1.5 rounded-full bg-red-500 text-white hover:bg-red-600"
                    >
                      Удалить
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}

          {/* Жалобы на комментарии */}
          <h2 className="text-lg font-bold p-5 border-b border-gray-200 dark:border-neutral-800 text-black dark:text-white">
            Жалобы на комментарии
          </h2>
          {reportedComments.length === 0 ? (
            <p className="text-center text-gray-500 dark:text-neutral-500 py-10 text-sm">Жалоб на комментарии нет.</p>
          ) : (
            reportedComments.map(({ post, comment }) => {
              const cu = users[comment.userId];
              return (
                <div key={comment.id} className="p-5 border-b border-gray-200 dark:border-neutral-800">
                  <div className="flex items-center gap-2 text-sm flex-wrap">
                    {cu && <Link href={`/u/${cu.username}`} className="font-bold text-black dark:text-white hover:underline">@{cu.username}</Link>}
                    <TimeAgo ts={comment.createdAt} className="text-xs text-gray-400 dark:text-neutral-500" />
                    <span className="text-xs text-gray-400 dark:text-neutral-500">· в посте</span>
                    <Link href={`/post/${post.id}?review=1`} className="text-xs font-semibold text-purple-600 dark:text-purple-400 hover:underline">
                      «{post.title}»
                    </Link>
                  </div>
                  <p className="mt-1 text-[15px] text-gray-900 dark:text-gray-100 whitespace-pre-wrap break-words">{comment.text}</p>
                  <p className="mt-2 text-sm text-gray-600 dark:text-neutral-400">
                    {comment.reports.length} {plural(comment.reports.length, ["жалоба", "жалобы", "жалоб"])}: {reasonsSummary(comment.reports)}
                  </p>
                  <p className="text-xs text-gray-400 dark:text-neutral-500 mt-0.5">От {names(comment.reports)} · Первая жалоба <TimeAgo ts={waitingSince(comment.reports)} /></p>
                  {caseControls("comment",comment.id)}
                  <div className="flex gap-2 mt-3 justify-end">
                    <button
                      onClick={() => withReason("Почему оставляете комментарий?", (reason) => dismissCommentReports(post.id,comment.id,reason))}
                      className="text-sm font-semibold px-4 py-1.5 rounded-full border border-gray-300 dark:border-neutral-700 text-gray-800 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-neutral-800"
                    >
                      Оставить комментарий
                    </button>
                    <button
                      onClick={() => withReason("Причина удаления комментария", (reason) => deleteComment(post.id,comment.id,reason))}
                      className="text-sm font-bold px-4 py-1.5 rounded-full bg-red-500 text-white hover:bg-red-600"
                    >
                      Удалить
                    </button>
                  </div>
                </div>
              );
            })
          )}

          {/* Жалобы на профили */}
          <h2 className="text-lg font-bold p-5 border-b border-gray-200 dark:border-neutral-800 text-black dark:text-white">
            Жалобы на профили
          </h2>
          {reportedAccounts.length === 0 ? (
            <p className="text-center text-gray-500 dark:text-neutral-500 py-10 text-sm">Жалоб на профили нет.</p>
          ) : (
            reportedAccounts.map(({ userId, reports }) => {
              const user = users[userId];
              if (!user) return null;
              return (
                <div key={userId} className="p-5 border-b border-gray-200 dark:border-neutral-800">
                  <Link href={`/u/${user.username}`} className="font-bold text-black dark:text-white hover:underline">
                    @{user.username}
                  </Link>
                  <p className="mt-2 text-sm text-gray-600 dark:text-neutral-400">
                    {reports.length} {plural(reports.length, ["жалоба", "жалобы", "жалоб"])}: {accountReasonsSummary(reports)}
                  </p>
                  <p className="text-xs text-gray-400 dark:text-neutral-500 mt-0.5">От {accountReportNames(reports)} · Первая жалоба <TimeAgo ts={waitingSince(reports)} /></p>
                  {caseControls("account",userId)}
                  <div className="mt-3 flex justify-end">
                    <button
                      onClick={() => withReason("Причина закрытия жалоб", (reason) => dismissAccountReports(userId,reason))}
                      className="text-sm font-semibold px-4 py-1.5 rounded-full border border-gray-300 dark:border-neutral-700 text-gray-800 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-neutral-800"
                    >
                      Закрыть жалобы
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>}
      </div>
      <div id="moderation-panel-post-removal" role="tabpanel" aria-labelledby="moderation-tab-post-removal" hidden={tab !== "post-removal"} tabIndex={0}>
        {tab === "post-removal" && <div className="surface-enter">
          <section aria-labelledby="deletion-requests" className="border-b border-gray-200 dark:border-neutral-800">
            <h2 id="deletion-requests" className="p-5 text-lg font-bold">Запросы на удаление</h2>
            {deletionRequests.length === 0 && <p className="px-5 pb-5 text-sm text-gray-500">Запросов пока нет.</p>}
            {deletionRequests.map((post) => (
              <div key={post.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 px-5 py-4 dark:border-neutral-800">
                <Link href={`/post/${post.id}?review=1`} className="min-w-0 break-words font-semibold hover:underline">
                  {post.title}
                </Link>
                {post.userId === currentUser.id ? (
                  <p className="text-sm text-gray-500">Запрос рассмотрит другой модератор</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <button className="rounded-full border px-4 py-1.5 text-sm" onClick={() => withReason("Почему отклоняете запрос?", (reason) => rejectPostDeletion(post.id,reason))}>Отклонить</button>
                    <button className="rounded-full bg-red-600 px-4 py-1.5 text-sm text-white"
                      onClick={() => withReason("Причина одобрения удаления", (reason) => void deletePost(post.id,reason))}>
                      Одобрить удаление
                    </button>
                  </div>
                )}
              </div>
            ))}
          </section>
        </div>}
      </div>
      <div id="moderation-panel-appeals" role="tabpanel" aria-labelledby="moderation-tab-appeals" hidden={tab !== "appeals"} tabIndex={0}>
        {tab === "appeals" && <div className="surface-enter">
          <AppealsPanel reviewOnly />
        </div>}
      </div>
      <div id="moderation-panel-restrictions" role="tabpanel" aria-labelledby="moderation-tab-restrictions" hidden={tab !== "restrictions"} tabIndex={0}>
        <AccountRestrictionsPanel />
      </div>
      <div id="moderation-panel-account-removal" role="tabpanel" aria-labelledby="moderation-tab-account-removal" hidden={tab !== "account-removal"} tabIndex={0}>
        <AccountDeletion moderation />
      </div>
      <div id="moderation-panel-statistics" role="tabpanel" aria-labelledby="moderation-tab-statistics" hidden={tab !== "statistics"} tabIndex={0}>
        {tab === "statistics" && <div className="surface-enter">
          <section className="border-b border-gray-200 p-5 dark:border-neutral-800">
            <h2 className="mb-3 text-lg font-bold">Сводка по сайту</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              {stats.map((s) => (
                <div key={s.label} className="bg-gray-50 dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-4 text-center">
                  <div className="text-2xl font-black text-black dark:text-white">{s.value}</div>
                  <div className="text-xs text-gray-500 dark:text-neutral-400 mt-0.5">{s.label}</div>
                </div>
              ))}
            </div>
          </section>
          <ModerationStats />
          <ModerationTrends />
        </div>}
      </div>
      <div id="moderation-panel-anonymous" role="tabpanel" aria-labelledby="moderation-tab-anonymous" hidden={tab !== "anonymous"} tabIndex={0}>
        {tab === "anonymous" && <div className="surface-enter">
          {/* Скрытые авторы */}
          <h2 className="text-lg font-bold p-5 border-b border-gray-200 dark:border-neutral-800 text-black dark:text-white">
            Анонимные посты и их авторы
          </h2>
          {anonymous.length === 0 ? (
            <p className="text-center text-gray-500 dark:text-neutral-500 py-10 text-sm">Анонимных постов нет.</p>
          ) : (
            anonymous.map((post) => <PostCard key={post.id} post={post} review />)
          )}
        </div>}
      </div>
      <div id="moderation-panel-history" role="tabpanel" aria-labelledby="moderation-tab-history" hidden={tab !== "history"} tabIndex={0}>
        {tab === "history" && <div className="surface-enter">
          <section className="border-b border-gray-200 p-5 dark:border-neutral-800">
            <h2 className="mb-3 text-lg font-bold">Журнал решений</h2>
            {moderationLog.length ? <ul className="space-y-3">
              {moderationLog.map((decision) => <li key={decision.id} className="border-b border-gray-100 pb-2 text-sm dark:border-neutral-800">
                <div className="flex flex-wrap gap-x-3"><strong>{decision.targetKind === "account" && decision.decision === "delete" ? "Аккаунт удалён" : decisions[decision.decision]}</strong><TimeAgo ts={decision.createdAt} /></div>
                <span>{decision.reason}</span>
              </li>)}
            </ul> : <p className="text-sm text-gray-500">Решений пока нет.</p>}
          </section>

          <section className="border-b border-gray-200 p-5 dark:border-neutral-800">
            <h2 className="mb-2 text-lg font-bold">Снимки материалов жалоб</h2>
            {reportSnapshots.map((item)=>(
              <details key={item.id} className="border-b border-gray-200 py-2 dark:border-neutral-800">
                <summary className="cursor-pointer text-sm">{item.commentId ? "Комментарий" : "Пост"} · {item.title} · {item.open ? "В работе" : "Архив"}</summary>
                <p className="mt-2 whitespace-pre-wrap break-words text-sm">{item.body}</p>
                <p className="text-xs text-gray-500">{item.reason} · <TimeAgo ts={item.createdAt} /></p>
              </details>
            ))}
            {!reportSnapshots.length && <p className="text-sm text-gray-500">Снимков пока нет.</p>}
          </section>
        </div>}
      </div>

      <dialog ref={reasonDialog} aria-labelledby="moderation-decision-title" onClose={()=>setDecision(undefined)}
        className="m-auto w-[min(94vw,28rem)] rounded-[26px] border border-gray-200 bg-white p-5 text-black shadow-xl backdrop:bg-black/40 backdrop:backdrop-blur-sm dark:border-neutral-700 dark:bg-neutral-950 dark:text-white">
        {decision && <form className="surface-enter grid gap-4" onSubmit={event=>{
          event.preventDefault();
          const reason = String(new FormData(event.currentTarget).get("reason") ?? "").trim();
          if (!reason) return;
          decision.apply(reason);
          reasonDialog.current?.close();
        }}>
          <h2 id="moderation-decision-title" className="text-lg font-bold">{decision.label}</h2>
          <textarea aria-label="Причина решения" name="reason" required maxLength={300} rows={4} className={inputClass} />
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="rounded-full border px-4 py-2 text-sm font-semibold" onClick={()=>reasonDialog.current?.close()}>Отмена</button>
            <button className={primaryBtn}>Подтвердить</button>
          </div>
        </form>}
      </dialog>

    </div>
  );
}


function AccountRestrictionsPanel() {
  const {users,restrictions,restrictAccount} = useContext(AppContext);
  const [userId,setUserId] = useState<number | null>(null);
  const target = userId !== null && users[userId]?.role === "user" ? userId : null;
  const [kind,setKind] = useState<RestrictionKind>("warning");
  const [reason,setReason] = useState("");
  const [hours,setHours] = useState(24);
  const [permanent,setPermanent] = useState(false);
  const [pending,setPending] = useState(false);

  return <section className="space-y-4 border-b border-gray-200 p-5 dark:border-neutral-800">
    <h2 className="text-lg font-bold">Меры модерации</h2>
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={async (event) => {
      event.preventDefault();
      if (pending || !target || !reason.trim() || kind === "ban" && !window.confirm("Заблокировать этот аккаунт?")) return;
      setPending(true);
      if (await restrictAccount(target,kind,reason.trim(),kind === "ban" && permanent ? undefined : hours)) setReason("");
      setPending(false);
    }}>
      <UserSearchPicker value={target} onChange={setUserId} disabled={pending} regularOnly />
      <label className="grid gap-1 text-sm">Мера
        <select value={kind} onChange={(e)=>setKind(e.target.value as RestrictionKind)} className="rounded-lg bg-gray-100 p-2 dark:bg-neutral-900">
          {Object.entries(restrictionLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      {kind === "ban" && <label className="text-sm"><input type="checkbox" checked={permanent} onChange={(e)=>setPermanent(e.target.checked)} /> Бессрочно</label>}
      {kind !== "warning" && !(kind === "ban" && permanent) && <label className="text-sm">Срок в часах
        <input type="number" min={1} max={8760} required value={hours} onChange={(e)=>setHours(Number(e.target.value))} className="ml-2 rounded-lg bg-gray-100 p-2 dark:bg-neutral-900" />
      </label>}
      <label className="grid gap-1 text-sm sm:col-span-2">Причина
        <textarea required maxLength={300} value={reason} onChange={(e)=>setReason(e.target.value)} className="rounded-lg bg-gray-100 p-2 dark:bg-neutral-900" />
      </label>
      <button className="rounded-lg bg-purple-700 p-2 text-sm font-semibold text-white disabled:opacity-50" disabled={pending || !target || !reason.trim()}>Применить меру</button>
    </form>
    <h3 className="font-semibold">История ограничений</h3>
    {restrictions.length ? <ul className="divide-y divide-gray-200 dark:divide-neutral-800">{restrictions.map((item)=>
      <li key={item.id} className="space-y-1 py-2 text-sm">
        <strong>{restrictionLabels[item.kind]} · @{users[item.userId]?.username}</strong>
        <div>{item.reason}</div>
        <div className="text-xs text-gray-500"><TimeAgo ts={item.createdAt} />
          {item.liftedAt ? " · снято" : item.endsAt ? ` · до ${new Date(item.endsAt).toLocaleString("ru-RU")}` : item.kind === "ban" ? " · бессрочно" : ""}
        </div>
      </li>)}</ul> : <p className="text-sm text-gray-500">Мер пока нет.</p>}
  </section>;
}
