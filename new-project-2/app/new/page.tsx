"use client";
import React, { useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AppContext, DRAFT_KEY } from "@/context/AppContext";
import { loadDraftMedia, saveDraftMedia } from "@/lib/mediaStore";
import type { PostMedia } from "@/lib/mediaStore";
import { uploadSocialFile } from "@/lib/socialMedia";
import type { PollInput, RevealMode } from "@/lib/social";
import PostTagPicker from "@/components/PostTagPicker";
import Avatar from "@/components/Avatar";
import BackBar from "@/components/BackBar";
import { cardClass, inputClass, primaryBtn } from "@/lib/ui";

const MAX_MEDIA_FILES = 5;
const MAX_FILE_SIZE = 25 * 1024 * 1024;
const MAX_TOTAL_SIZE = 50 * 1024 * 1024;

const REVEAL_OPTIONS = Array.from({ length: 100 }, (_, index) => index + 1);
const REVEAL_ROW_HEIGHT = 32;

function RevealLikesPicker({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const wheel = useRef<HTMLDivElement>(null);
  const selected = Math.min(100, Math.max(1, Math.round(value) || 1));
  const scrollSelection = useRef(selected);

  useLayoutEffect(() => {
    const element = wheel.current;
    if (!element || scrollSelection.current === selected && element.scrollTop !== 0) return;
    scrollSelection.current = selected;
    element.scrollTop = (selected - 1) * REVEAL_ROW_HEIGHT;
  }, [selected]);

  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="relative w-20 rounded-2xl bg-white/80 ring-1 ring-purple-200 dark:bg-neutral-900 dark:ring-purple-800">
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-1 top-8 h-8 rounded-lg bg-purple-200/70 dark:bg-purple-800/70" />
        <div
          ref={wheel}
          aria-label="Барабан лайков"
          className="relative h-24 snap-y snap-mandatory overflow-y-auto overscroll-y-contain py-8 [scrollbar-width:none]"
          onScroll={(event) => {
            const next = Math.round(event.currentTarget.scrollTop / REVEAL_ROW_HEIGHT) + 1;
            if (next === scrollSelection.current || next < 1 || next > 100) return;
            scrollSelection.current = next;
            onChange(next);
          }}
        >
          {REVEAL_OPTIONS.map((option) => (
            <button key={option} type="button" tabIndex={-1} aria-pressed={selected === option}
              onClick={() => onChange(option)}
              className="block h-8 w-full snap-center text-center text-sm font-semibold tabular-nums text-purple-800/65 aria-pressed:text-base aria-pressed:font-bold aria-pressed:text-purple-950 dark:text-purple-300/80 dark:aria-pressed:text-white">
              {option}
            </button>
          ))}
        </div>
      </div>
      <label className="flex flex-col gap-1 text-xs text-purple-800 dark:text-purple-300">
        Ввести число
        <input
          type="number" min={1} max={100} step={1} required value={value || ""}
          onChange={(event) => onChange(Number(event.target.value))}
          className="w-20 rounded-lg border border-purple-200 bg-white p-1.5 text-center text-sm font-bold text-black outline-none focus:ring-2 focus:ring-purple-400 dark:border-purple-700 dark:bg-neutral-800 dark:text-white"
        />
      </label>
    </div>
  );
}

function PendingMediaPreview({ file, onRemove, displayName = file.name }: {
  file: File; onRemove?: () => void; displayName?: string;
}) {
  const [src, setSrc] = useState("");

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const frame = requestAnimationFrame(() => setSrc(url));
    return () => {
      cancelAnimationFrame(frame);
      URL.revokeObjectURL(url);
    };
  }, [file]);

  const size = file.size < 1024 * 1024
    ? `${Math.max(1, Math.round(file.size / 1024))} КБ`
    : `${(file.size / (1024 * 1024)).toFixed(1)} МБ`;

  return (
    <div className="relative overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-neutral-700 dark:bg-neutral-900">
      {src && file.type.startsWith("image/") ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={displayName} className="h-36 w-full object-cover" />
      ) : src && file.type.startsWith("video/") ? (
        <video src={src} controls playsInline className="h-36 w-full bg-black object-contain" />
      ) : file.type.startsWith("audio/") && src ? (
        <div className="p-3">
          <p className="mb-2 truncate text-xs font-semibold text-gray-600 dark:text-gray-300">{displayName}</p>
          <audio src={src} controls preload="metadata" className="w-full" />
        </div>
      ) : (
        <div className="flex h-36 items-center justify-center px-3 text-center text-sm font-semibold text-gray-600 dark:text-gray-300">
          {file.type.startsWith("audio/") ? "Аудио" : "Файл"} · {displayName}
        </div>
      )}
      {onRemove && <div className="flex items-center justify-between gap-2 p-2">
        <span className="min-w-0 truncate text-xs text-gray-500 dark:text-neutral-400">{file.name} · {size}</span>
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Удалить ${file.name}`}
          className="shrink-0 rounded-full px-2 py-1 text-xs font-bold text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
        >
          Удалить
        </button>
      </div>}
    </div>
  );
}

export default function NewPostPage() {
  const { ready, currentUser } = useContext(AppContext);
  if (!ready) return <div className={`${cardClass} p-5`}>Загрузка черновика…</div>;
  return <DraftWorkspace key={currentUser.id} userId={currentUser.id} />;
}

type DraftSummary = {id: string; title: string; updatedAt: number};

function listDrafts(userId: number): DraftSummary[] {
  const prefix = `${DRAFT_KEY}:${userId}`;
  try {
    return Object.keys(localStorage).flatMap((key) => {
      if (key !== prefix && !key.startsWith(`${prefix}:`)) return [];
      try {
        const draft = JSON.parse(localStorage.getItem(key) ?? "{}");
        return [{id:key.slice(DRAFT_KEY.length + 1),title:String(draft.title || draft.body || "Без заголовка"),updatedAt:Number(draft.updatedAt) || 0}];
      } catch { return []; }
    }).sort((a,b)=>b.updatedAt-a.updatedAt);
  } catch { return []; }
}

function DraftWorkspace({userId}: {userId: number}) {
  const [drafts,setDrafts] = useState<DraftSummary[]>([]);
  const [selected,setSelected] = useState(String(userId));
  const [busy,setBusy] = useState(false);
  const refresh = () => setDrafts(listDrafts(userId));
  useEffect(() => {
    const timer = window.setTimeout(() => setDrafts(listDrafts(userId)),0);
    return () => window.clearTimeout(timer);
  }, [userId]);

  return <>
    <section className={`${cardClass} mb-3 space-y-3 p-4`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold">Черновики на этом устройстве</h2>
        <button type="button" className={primaryBtn} disabled={busy}
          onClick={()=>setSelected(`${userId}:${crypto.randomUUID()}`)}>Новый черновик</button>
      </div>
      {drafts.length > 0 && <ul className="divide-y divide-gray-200 dark:divide-neutral-800">{drafts.map((draft) =>
        <li key={draft.id} className="flex items-center gap-3 py-2">
          <DraftThumbnail key={draft.updatedAt} id={draft.id} />
          <button type="button" disabled={busy} aria-pressed={selected===draft.id} onClick={()=>setSelected(draft.id)}
            className="min-w-0 flex-1 text-left text-sm hover:underline">
            <span className="block truncate font-semibold">{draft.title}</span>
            {draft.updatedAt>0 && <span className="text-xs text-gray-500">{new Date(draft.updatedAt).toLocaleString("ru-RU")}</span>}
          </button>
          <button type="button" disabled={busy} className="text-sm text-red-500" onClick={async () => {
            if (!window.confirm("Удалить этот черновик?")) return;
            setBusy(true);
            try {
              await saveDraftMedia(draft.id,[]);
              localStorage.removeItem(`${DRAFT_KEY}:${draft.id}`);
              if(selected===draft.id) setSelected(`${userId}:${crypto.randomUUID()}`);
              refresh();
            } catch { window.alert("Не удалось удалить черновик."); }
            finally { setBusy(false); }
          }}>Удалить</button>
        </li>)}</ul>}
    </section>
    <PostComposer key={selected} draftId={selected} onDraftChange={refresh} onPublishing={setBusy} onPublished={() => {
      setSelected(`${userId}:${crypto.randomUUID()}`);
      refresh();
    }} />
  </>;
}

function DraftThumbnail({id}: {id: string}) {
  const [source,setSource] = useState("");
  useEffect(() => {
    let active = true;
    let url = "";
    void loadDraftMedia(id).then((files) => {
      const image = files.find((file) => file.type.startsWith("image/"));
      if (active && image) {
        url = URL.createObjectURL(image);
        setSource(url);
      }
    }).catch(()=>{});
    return () => { active=false; if (url) URL.revokeObjectURL(url); };
  }, [id]);
  // eslint-disable-next-line @next/next/no-img-element
  return source ? <img src={source} alt="" className="h-9 w-9 rounded object-cover" /> : null;
}

function PostComposer({ draftId, onDraftChange, onPublishing, onPublished }: { draftId: string; onDraftChange: () => void; onPublishing: (busy: boolean) => void; onPublished: () => void }) {
  const router = useRouter();
  const { addPost,currentUser } = useContext(AppContext);

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [poll, setPoll] = useState<PollInput | null>(null);
  const [revealLikes, setRevealLikes] = useState<number>(5);
  const [revealMode, setRevealMode] = useState<RevealMode>("likes");
  const [revealMinutes, setRevealMinutes] = useState(60);
  const [draftLoaded, setDraftLoaded] = useState(false);
  const preview = useRef<HTMLDialogElement>(null);
  const [previewOpen,setPreviewOpen] = useState(false);
  const [mediaFiles, setMediaFiles] = useState<File[]>([]);
  const [mediaError, setMediaError] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [draftError, setDraftError] = useState("");
  const [uploading,setUploading] = useState(false);
  const [progress,setProgress] = useState<number[]>([]);
  const [retryUpload,setRetryUpload] = useState(false);
  const uploadedFiles = useRef(new WeakMap<File,PostMedia>());
  const uploadController = useRef<AbortController | null>(null);
  const mediaInput = useRef<HTMLInputElement>(null);
  const draftWrites = useRef(Promise.resolve());
  const textKey = `${DRAFT_KEY}:${draftId}`;

  useEffect(() => {
    return () => uploadController.current?.abort();
  }, []);

  useEffect(() => {
    let active = true;
    const restore = async () => {
      try {
        const legacy = !draftId.includes(":") && !localStorage.getItem(textKey) && localStorage.getItem(DRAFT_KEY);
        if (legacy) {
          localStorage.setItem(textKey, legacy);
          localStorage.removeItem(DRAFT_KEY);
        }
        const raw = localStorage.getItem(textKey);
        if (raw) {
          const draft = JSON.parse(raw) as { title?: string; body?: string; revealLikes?: number; revealMode?: RevealMode; revealMinutes?: number; tags?: string[]; poll?: PollInput };
          setTitle(draft.title ?? "");
          setBody(draft.body ?? "");
          if (draft.poll && typeof draft.poll.question === "string" && Array.isArray(draft.poll.options)) setPoll(draft.poll);
          if (Array.isArray(draft.tags)) setTags(draft.tags.filter((tag) => typeof tag === "string"));
          if (draft.revealMode === "time" || draft.revealMode === "public") setRevealMode(draft.revealMode);
          if (typeof draft.revealMinutes === "number") setRevealMinutes(draft.revealMinutes);
          if (typeof draft.revealLikes === "number") setRevealLikes(draft.revealLikes);
        }
      } catch {
        setDraftError("Не удалось открыть текст черновика.");
      }
      try {
        const files = await loadDraftMedia(draftId);
        if (active) setMediaFiles(files);
      } catch {
        if (active) setDraftError("Не удалось открыть вложения черновика.");
      } finally {
        if (active) {
          setDraftLoaded(true);
        }
      }
    };
    void restore();
    return () => { active = false; };
  }, [textKey, draftId]);

  const saveText = (nextTitle: string, nextBody: string, nextThreshold: number, mode = revealMode, minutes = revealMinutes, files = mediaFiles, nextTags = tags, nextPoll = poll) => {
    setTitle(nextTitle);
    setBody(nextBody);
    setTags(nextTags);
    setPoll(nextPoll);
    setRevealLikes(nextThreshold);
    setRevealMode(mode);
    setRevealMinutes(minutes);
    try {
      if (!nextTitle && !nextBody && nextThreshold === 5 && mode === "likes" && !files.length && !nextTags.length && !nextPoll) localStorage.removeItem(textKey);
      else localStorage.setItem(textKey, JSON.stringify({
        title: nextTitle, body: nextBody, revealLikes: nextThreshold, revealMode: mode, revealMinutes: minutes, tags: nextTags, poll: nextPoll, updatedAt: Date.now(),
      }));
      onDraftChange();
    } catch {
      setDraftError("Не удалось сохранить текст черновика.");
    }
  };

  const updateMedia = (files: File[]) => {
    setMediaFiles(files);
    setProgress([]);
    setRetryUpload(false);
    draftWrites.current = saveDraftMedia(draftId, files)
      .catch(() => setDraftError("Не удалось сохранить вложения черновика."));
    saveText(title,body,revealLikes,revealMode,revealMinutes,files);
  };

  const addMediaFiles = (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (!selected.length) return;
    const next = [...mediaFiles, ...selected];
    if (next.length > MAX_MEDIA_FILES) {
      setMediaError(`Можно добавить не более ${MAX_MEDIA_FILES} файлов.`);
      return;
    }
    if (selected.some((file) => !/^(image|video|audio)\//.test(file.type))) {
      setMediaError("Поддерживаются только фото, видео и аудио.");
      return;
    }
    if (selected.some((file) => file.size > MAX_FILE_SIZE) || next.reduce((sum, file) => sum + file.size, 0) > MAX_TOTAL_SIZE) {
      setMediaError("Размер одного файла — до 25 МБ, общий размер вложений — до 50 МБ.");
      return;
    }
    setMediaError("");
    updateMedia(next);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const likes = Math.min(100, Math.max(1, Math.floor(revealLikes) || 1));
    if (!draftLoaded || !title.trim() || !body.trim() || publishing || uploadController.current) return;
    const controller = new AbortController();
    uploadController.current = controller;
    setPublishing(true);
    onPublishing(true);
    setMediaError("");
    try {
      await draftWrites.current;
      setProgress(mediaFiles.map((file) => uploadedFiles.current.has(file) ? 100 : 0));
      setUploading(mediaFiles.some((file)=>!uploadedFiles.current.has(file)));
      const media: PostMedia[] = [];
      for (const [index,file] of mediaFiles.entries()) {
        let attachment = uploadedFiles.current.get(file);
        if (!attachment) {
          const uploaded = await uploadSocialFile(file,controller.signal,(percent)=>
            setProgress((previous)=>previous.map((value,i)=>i===index ? percent : value)),true);
          attachment = {...uploaded,kind:uploaded.mimeType.split("/")[0] as PostMedia["kind"]};
          uploadedFiles.current.set(file,attachment);
          setProgress((previous)=>previous.map((value,i)=>i===index ? 100 : value));
        }
        media.push(attachment);
      }
      setUploading(false);
      setRetryUpload(false);
      const id = await addPost(title.trim(), body.trim(), {mode: revealMode, likes, minutes: revealMinutes}, media, tags, poll ?? undefined);
      if (id === undefined) return;
      try {
        localStorage.removeItem(textKey);
      } catch {}
      await saveDraftMedia(draftId, []).catch(() => {});
      onPublished();
      router.replace(`/post/${id}`);
    } catch (error) {
      setMediaError(error instanceof Error ? error.message : "Не удалось сохранить вложения. Попробуйте ещё раз.");
      setRetryUpload(mediaFiles.length > 0);
    } finally {
      uploadController.current = null;
      setUploading(false);
      setPublishing(false);
      onPublishing(false);
    }
  };

  return (
    <div className={cardClass}>
      <BackBar label="Назад" />
      <form onSubmit={submit} className="p-5 flex flex-col gap-4">
        <fieldset disabled={!draftLoaded || publishing} className="flex min-w-0 flex-col gap-4 disabled:opacity-70">
          <div>
            <h1 className="text-2xl font-black text-black dark:text-white">Новый пост</h1>
            <p className="text-sm text-gray-500 dark:text-neutral-400 mt-1">
              Заголовок и текст можно исправить в течение 15 минут после публикации. Черновик и вложения сохраняются на этом устройстве.
            </p>
          </div>

          <input
            type="text" placeholder="Заголовок" value={title} maxLength={80}
            onChange={(e) => saveText(e.target.value, body, revealLikes)} required autoFocus
            className={`${inputClass} font-medium`}
          />
          <div>
            <textarea
              placeholder="Что у вас нового?" value={body} maxLength={600}
              onChange={(e) => saveText(title, e.target.value, revealLikes)} required
              className={`${inputClass} min-h-[160px] resize-none`}
            />
            <div className="text-right text-xs text-gray-400 dark:text-neutral-500 mt-1">{body.length}/600</div>
          </div>

          <section className="space-y-2">
            <button type="button" className="rounded-full border px-4 py-2 text-sm font-semibold"
              onClick={()=>saveText(title,body,revealLikes,revealMode,revealMinutes,mediaFiles,tags,poll ? null : {question:"",options:["",""]})}>
              {poll ? "Убрать опрос" : "Добавить опрос"}
            </button>
            {poll && <div className="grid gap-2 rounded-xl border border-gray-200 p-3 dark:border-neutral-800">
              <input required maxLength={120} aria-label="Вопрос опроса" placeholder="Вопрос опроса" value={poll.question} className={inputClass}
                onChange={(event)=>saveText(title,body,revealLikes,revealMode,revealMinutes,mediaFiles,tags,{...poll,question:event.target.value})} />
              {poll.options.map((option,index)=><div key={index} className="flex gap-2">
                <input required maxLength={80} aria-label={`Вариант ${index+1}`} placeholder={`Вариант ${index+1}`} value={option} className={inputClass}
                  onChange={(event)=>saveText(title,body,revealLikes,revealMode,revealMinutes,mediaFiles,tags,
                    {...poll,options:poll.options.map((value,i)=>i===index ? event.target.value : value)})} />
                {poll.options.length>2 && <button type="button" aria-label={`Убрать вариант ${index+1}`}
                  onClick={()=>saveText(title,body,revealLikes,revealMode,revealMinutes,mediaFiles,tags,
                    {...poll,options:poll.options.filter((_,i)=>i!==index)})}>×</button>}
              </div>)}
              {poll.options.length<5 && <button type="button" className="text-left text-sm font-semibold underline"
                onClick={()=>saveText(title,body,revealLikes,revealMode,revealMinutes,mediaFiles,tags,
                  {...poll,options:[...poll.options,""]})}>Добавить вариант</button>}
            </div>}
          </section>

          <PostTagPicker tags={tags}
            onChange={(nextTags) => saveText(title, body, revealLikes, revealMode, revealMinutes, mediaFiles, nextTags)} />

          <section className="rounded-2xl border border-dashed border-gray-300 bg-gray-50 p-4 dark:border-neutral-700 dark:bg-neutral-900/60">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-black dark:text-white">Медиа к публикации</h2>
                <p className="mt-1 text-xs text-gray-500 dark:text-neutral-400">Фото, видео или аудио · до 5 файлов · хранятся на этом устройстве</p>
                <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">Фото очищаются от геометок. Проверьте, видны ли в кадре лица или личные данные.</p>
              </div>
              <button type="button" onClick={() => mediaInput.current?.click()}
                aria-label="Добавить фото, видео или аудио" title="Добавить медиа"
                className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-gray-300 bg-white text-gray-800 transition hover:border-purple-400 hover:text-purple-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-500 dark:border-neutral-700 dark:bg-neutral-950 dark:text-gray-200 dark:hover:text-purple-300">
                <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m21 11.5-8.9 8.9a5 5 0 0 1-7.1-7.1l9.2-9.2a3.5 3.5 0 0 1 5 5l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5" />
                </svg>
              </button>
              <input ref={mediaInput} type="file" accept="image/*,video/*,audio/*" multiple onChange={addMediaFiles} hidden />
            </div>
            {mediaFiles.length > 0 && (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {mediaFiles.map((file, index) => (
                  <PendingMediaPreview
                    key={`${file.name}-${file.lastModified}-${index}`}
                    file={file}
                    onRemove={() => updateMedia(mediaFiles.filter((_, itemIndex) => itemIndex !== index))}
                  />
                ))}
              </div>
            )}
            {mediaError && <p role="alert" className="mt-3 text-sm font-medium text-red-600 dark:text-red-400">{mediaError}</p>}
          </section>

          <div className="bg-purple-50 dark:bg-purple-900/20 p-4 rounded-xl border border-purple-100 dark:border-purple-800/50">
            <label className="flex flex-wrap items-center justify-between gap-3 text-sm font-semibold">
              Когда показать автора
              <select className={inputClass} value={revealMode}
                onChange={(event) => saveText(title, body, revealLikes, event.target.value as RevealMode)}>
                <option value="likes">После нужного числа лайков</option>
                <option value="time">Через заданное время</option>
                <option value="public">Сразу, без скрытия</option>
              </select>
            </label>
            {revealMode === "likes" && <div className="mt-3">
              <RevealLikesPicker value={revealLikes} onChange={(value) => saveText(title, body, value)} />
              <p className="mt-2 text-xs text-purple-800 dark:text-purple-300">Свои лайки не считаются.</p>
            </div>}
            {revealMode === "time" && (
              <label className="mt-3 flex max-w-xs flex-col gap-1 text-sm">
                Минут до раскрытия (от 1 до 43 200)
                <input className={inputClass} type="number" min={1} max={43200} required
                  value={revealMinutes || ""} onChange={(event) => saveText(title, body, revealLikes, "time", Number(event.target.value))} />
              </label>
            )}
          </div>

          {draftError && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{draftError}</p>}
          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <button type="button" className="rounded-full border px-4 py-2 text-sm font-semibold hover:border-purple-500"
              onClick={()=>{setPreviewOpen(true);preview.current?.showModal();}}>Как увидит читатель</button>
            <button type="submit" disabled={!draftLoaded || publishing} className={primaryBtn}>
              {publishing ? "Сохраняем…" : retryUpload ? "Повторить загрузку и опубликовать" : "Опубликовать"}
            </button>
          </div>
        </fieldset>
        {progress.length>0 && <section aria-label="Загрузка вложений" className="space-y-2 rounded-xl border border-gray-200 p-3 dark:border-neutral-800">
          {mediaFiles.map((file,index)=><label key={index} className="grid gap-1 text-xs">
            <span className="break-all">{file.name} · {progress[index] ?? 0}%</span>
            <progress value={progress[index] ?? 0} max={100} className="w-full" />
          </label>)}
          {uploading && <button type="button" className="text-sm font-semibold underline" onClick={()=>uploadController.current?.abort()}>
            Отменить загрузку
          </button>}
        </section>}
      </form>
      <dialog ref={preview} onClose={()=>setPreviewOpen(false)} aria-labelledby="post-preview-title" className="m-auto max-h-[85dvh] w-[min(94vw,34rem)] rounded-[28px] border border-gray-200 bg-white p-5 text-black shadow-xl backdrop:bg-black/40 backdrop:backdrop-blur-sm dark:border-neutral-700 dark:bg-neutral-950 dark:text-white">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 id="post-preview-title" className="text-sm font-bold">Как увидит читатель</h2>
          <button type="button" className="rounded-full border px-3 py-1 text-sm" onClick={()=>preview.current?.close()}>Закрыть</button>
        </div>
        <div className="surface-enter space-y-3 rounded-2xl bg-gray-50 p-4 dark:bg-neutral-900">
          <div className="flex items-center gap-2 text-sm font-bold">
            {revealMode === "public" ? <Avatar src={currentUser.image} sizeClass="size-8" /> :
              <span aria-hidden="true" className="grid size-8 place-items-center rounded-full bg-neutral-200 dark:bg-neutral-700">?</span>}
            {revealMode === "public" ? `@${currentUser.username}` : "Анонимный автор"}
          </div>
          <h3 className="break-words text-lg font-bold">{title.trim() || "Заголовок"}</h3>
          <p className="whitespace-pre-wrap break-words">{body.trim() || "Текст публикации"}</p>
          {tags.length>0 && <p className="break-words text-sm text-purple-700 dark:text-purple-300">{tags.map(tag=>`#${tag}`).join(" ")}</p>}
          {poll?.question.trim() && <div className="grid gap-2 rounded-xl border p-3 text-sm">
            <strong>{poll.question}</strong>
            {poll.options.filter(option=>option.trim()).map((option,index)=><span key={index}>{option}</span>)}
          </div>}
          {previewOpen && mediaFiles.length>0 && <div className="grid gap-2 sm:grid-cols-2">
            {mediaFiles.map((file,index)=><PendingMediaPreview key={index} file={file}
              displayName={revealMode !== "public" ? "Вложение" : file.type.startsWith("image/") ? "Фото.webp" : file.name} />)}
          </div>}
          {revealMode !== "public" && <p className="text-sm font-semibold text-purple-700 dark:text-purple-300">
            {revealMode === "likes" ? `Лайков для раскрытия: ${revealLikes}` : `Раскрытие через ${revealMinutes} мин.`}
          </p>}
        </div>
      </dialog>
    </div>
  );
}
