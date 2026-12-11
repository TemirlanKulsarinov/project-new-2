"use client";
import type { FileAttachment } from "@/lib/mediaStore";
import React, {
  createContext,
  useState,
  useEffect,
  useCallback,
  useRef,
  ReactNode,
} from "react";
import { clearMediaFiles, prepareMediaStorage } from "@/lib/mediaStore";
import type { PostMedia } from "@/lib/mediaStore";
import { CHAT_REACTIONS, type RevealMode, type RevealSettings, type SocialSnapshot, type ProfileDetails, type ModerationDecision, type PreferenceKind, type RestrictionKind, type PollInput, type PostPoll } from "@/lib/social";
export { CHAT_REACTIONS, MESSAGE_EDIT_WINDOW_MS, POST_EDIT_WINDOW_MS } from "@/lib/social";

/* ------------------------------ Типы ------------------------------ */

export interface User {
  id: number;
  username: string;
  firstName: string;
  lastName: string;
  image: string;
  bio: string;
  verified?: boolean;
  role?: "user" | "moderator";
}

export interface Report {
  userId: number;
  reason: string;
  createdAt: number;
}

export interface Comment {
  id: number;
  userId: number;
  text: string;
  createdAt: number;
  reports: Report[];
  parentId?: number | null;
}

const REVEAL_STYLES = ["prism", "sunburst", "comet"] as const;
const REVEAL_STYLE_KEY = "secretspace-reveal-style";
export type RevealStyle = typeof REVEAL_STYLES[number];


export interface Post {
  poll?: PostPoll | null;
  tags?: string[];
  id: number;
  userId: number;
  title: string;
  body: string;
  afterword?: string | null;
  likes: number;
  likedBy: number[]; // кто из пользователей поставил лайк
  isAnonymous: boolean;
  revealLikes: number;
  revealMode: RevealMode;
  revealAt: number | null;
  revealedAt: number | null;
  createdAt: number;
  comments: Comment[];
  reports: Report[];
  media: PostMedia[];
  repostedBy: number[];
  deletionRequested?: boolean;
}

export type NotificationType = "reveal" | "comment" | "report" | "moderation" | "mention" | "message";

export interface AppNotification {
  id: number;
  userId: number; // получатель
  type: NotificationType;
  postId: number | null;
  detail?: string;
  commentId?: number;
  fromUserId?: number;
  createdAt: number;
  read: boolean;
}



export interface ChatMessage {
  id: number;
  fromUserId: number;
  toUserId: number;
  text: string;
  createdAt: number;
  attachments?: FileAttachment[];
  replyToId?: number | null;
  forwarded?: boolean;
  editedAt?: number;
  readAt?: number | null;
  reactions?: Record<number, string>;
}

export function messagePreview(message: ChatMessage) {
  return message.text || message.attachments?.map(({ name }) => name).join(", ") || "Вложение";
}

export function isInConversation(message: ChatMessage, a: number, b: number) {
  return (message.fromUserId === a && message.toUserId === b) ||
    (message.fromUserId === b && message.toUserId === a);
}

export interface AccountReport {
  reporterId: number;
  targetUserId: number;
  reason: string;
  createdAt: number;
}

export interface ToastItem {
  id: number;
  text: string;
}

export const REPORT_REASONS = [
  "Спам или реклама",
  "Оскорбления и травля",
  "Раскрытие личных данных",
  "Недопустимый контент",
  "Другое",
];

/* ---------------------------- Утилиты ----------------------------- */

let idCounter = 0;
export const nextId = () => Date.now() * 1000 + (idCounter++ % 1000);

// Аватар из DiceBear. scale < 100 уменьшает рисунок внутри холста,
// поэтому голова и плечи не обрезаются круглой маской.
export const makeAvatar = (seed: string, bg: string) =>
  `https://api.dicebear.com/7.x/notionists/svg?seed=${encodeURIComponent(seed)}&scale=82&backgroundColor=${bg}`;

const AVATAR_COLORS = ["e9d5ff", "bfdbfe", "fde68a", "fbcfe8", "bbf7d0", "c7d2fe", "fecaca", "a7f3d0", "fed7aa", "bae6fd"];

export const avatarFor = (username: string) => {
  let hash = 0;
  for (const ch of username) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return makeAvatar(username, AVATAR_COLORS[hash % AVATAR_COLORS.length]);
};

// Идентификаторы встроенных профилей в прежних версиях локального хранилища.
const guestUser: User = { id: 0, username: "", firstName: "", lastName: "", image: "", bio: "" };

/* ------------------------------ Контекст ------------------------------ */

interface AppContextType {
  ready: boolean;
  hiddenPosts: number[];
  downrankedTags: string[];
  reportSnapshots: SocialSnapshot["reportSnapshots"];
  moderationCases: SocialSnapshot["moderationCases"];
  updateModerationCase: (kind:string,targetId:number,fields:{assigneeId?:number|null;urgent?:boolean})=>Promise<boolean>;
  setPostHidden: (postId: number, enabled: boolean) => Promise<boolean>;
  setTagDownranked: (tag: string, enabled: boolean) => Promise<boolean>;
  voteOnPoll: (postId: number, choice: number) => void;
  socialError: string;
  preferences: SocialSnapshot["preferences"];
  restrictions: SocialSnapshot["restrictions"];
  setNotificationKind: (kind: PreferenceKind, enabled: boolean) => void;
  mutePost: (postId: number, enabled: boolean) => void;
  restrictAccount: (userId: number, kind: RestrictionKind, reason: string, hours?: number) => Promise<boolean>;
  socialStatus: "loading" | "ready" | "error";
  watching: number[];
  tags: string[];
  profileDetails: Record<number, ProfileDetails>;
  moderationLog: ModerationDecision[];
  toggleWatch: (id: number) => void;
  toggleTag: (tag: string) => void;
  readConversation: (userId: number) => void;
  updateProfileDetails: (details: ProfileDetails) => Promise<boolean>;
  posts: Post[];
  users: Record<number, User>;
  currentUser: User;
  savedAccounts: AccountProfile[];
  authStatus: "loading" | "guest" | "signed-in" | "error";
  signOut: () => Promise<void>;
  acceptAccount: (account: AccountPayload) => void;
  enteringAfterAuth: boolean;
  finishAccountTransition: () => void;
  isModerator: boolean;
  theme: "light" | "dark";
  savedIds: number[]; // сохранённые посты текущего пользователя (новые первыми)
  followingIds: number[];
  followerCounts: Record<number, number>;
  followingCounts: Record<number, number>;
  blockedUserIds: number[];
  blockedByUserIds: number[];
  messages: ChatMessage[];
  accountReports: AccountReport[];
  notifications: AppNotification[]; // только для текущего пользователя
  unreadCount: number;
  toasts: ToastItem[];
  toggleTheme: () => void;
  updateUser: (id: number, firstName: string, lastName: string, bio: string) => Promise<boolean>;
  addPost: (title: string, body: string, settings: RevealSettings, media?: PostMedia[], tags?: string[], poll?: PollInput) => Promise<number | undefined>;
  editPost: (id: number, title: string, body: string) => Promise<boolean>;
  deletePost: (id: number, reason?: string) => Promise<"deleted" | "requested" | undefined>;
  rejectPostDeletion: (id: number, reason: string) => void;
  toggleLike: (postId: number) => void;
  reveal: { postId: number; style: RevealStyle } | null;
  toggleRepost: (postId: number) => void;
  toggleBookmark: (postId: number) => void;
  toggleFollow: (userId: number) => void;
  blockUser: (userId: number) => void;
  unblockUser: (userId: number) => void;
  reportUser: (userId: number, reason: string) => void;
  dismissAccountReports: (userId: number, reason: string) => void;
  addAfterword: (postId: number, text: string) => Promise<boolean>;
  sendMessage: (userId: number, text: string, replyToId?: number, attachments?: FileAttachment[], clientKey?: string) => Promise<boolean>;
  editMessage: (id: number, text: string) => Promise<boolean>;
  deleteMessage: (id: number) => void;
  reactToMessage: (id: number, reaction: typeof CHAT_REACTIONS[number]) => void;
  addComment: (postId: number, text: string, parentId?: number) => Promise<boolean>;
  deleteComment: (postId: number, commentId: number, reason?: string) => void;
  reportPost: (postId: number, reason: string) => void;
  reportComment: (postId: number, commentId: number, reason: string) => void;
  dismissReports: (postId: number, reason: string) => void;
  dismissCommentReports: (postId: number, commentId: number, reason: string) => void;
  markNotificationsRead: (id?: number) => void;
  pushToast: (text: string) => void;
  resetData: () => Promise<void>;
}

export const AppContext = createContext<AppContextType>({} as AppContextType);

// Ключи localStorage. Всё состояние сайта лежит в STORAGE_KEY, остальное это настройки интерфейса.
export const STORAGE_KEY = "secretspace-v5";
const LEGACY_STORAGE_KEYS = ["secretspace-v3", "secretspace-v4"];
const THEME_KEY = "secretspace-theme";
export const FEED_PREFS_KEY = "secretspace-feed";
export const DRAFT_KEY = "secretspace-draft";
export const INTRO_KEY = "secretspace-intro";

const emptySocial: SocialSnapshot = {
  posts: [], hiddenPosts: [], downrankedTags: [], reportSnapshots: [], moderationCases: [], preferences: { disabled: [], mutedPosts: [] }, restrictions: [], directory: [], messages: [], notifications: [], accountReports: [], watching: [], bookmarks: [],
  following: [], followerCounts: {}, followingCounts: {}, blocked: [], blockedBy: [], tags: [], profiles: {}, moderationLog: [],
};

type AccountProfile = Omit<User, "image">;
type AccountPayload = { user: AccountProfile | null; profiles: AccountProfile[]; savedAccounts: AccountProfile[] };

export function AppProvider({ children }: { children: ReactNode }) {
  const [social, setSocial] = useState(emptySocial);
  const socialRef = useRef(emptySocial);
  const [socialError, setSocialError] = useState("");
  const [socialStatus, setSocialStatus] = useState<AppContextType["socialStatus"]>("loading");
  const syncSequence = useRef(0);
  const mutationQueue = useRef(Promise.resolve());
  const pendingMutations = useRef(0);
  const [users, setUsers] = useState<Record<number, User>>({});
  const [currentUserId, setCurrentUserId] = useState<number>(guestUser.id);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [authStatus, setAuthStatus] = useState<AppContextType["authStatus"]>("loading");
  const [enteringAfterAuth, setEnteringAfterAuth] = useState(false);
  const finishAccountTransition = useCallback(() => setEnteringAfterAuth(false), []);
  const accountRequest = useRef<AbortController | null>(null);
  const [savedAccounts, setSavedAccounts] = useState<AccountProfile[]>([]);
  const [reveal, setReveal] = useState<AppContextType["reveal"]>(null);
  const nextRevealStyle = useRef(0);
  useEffect(() => {
    if (reveal === null) return;
    const timer = window.setTimeout(() => setReveal(null), 2400);
    return () => window.clearTimeout(timer);
  }, [reveal]);
  const [ready, setReady] = useState(false);

  const restoreLocalData = useCallback(() => {
    try {
      const savedStyle = localStorage.getItem(REVEAL_STYLE_KEY);
      nextRevealStyle.current = Math.max(REVEAL_STYLES.findIndex((style) => style === savedStyle), 0);
      if (!localStorage.getItem(STORAGE_KEY) && LEGACY_STORAGE_KEYS.some((key) => localStorage.getItem(key))) {
        Object.keys(localStorage)
          .filter((key) => key === DRAFT_KEY || key.startsWith(`${DRAFT_KEY}:`))
          .forEach((key) => localStorage.removeItem(key));
      }
      LEGACY_STORAGE_KEYS.forEach((key) => localStorage.removeItem(key));
    } catch {
      // Локальное хранилище может быть недоступно.
    }
    setTheme(document.documentElement.classList.contains("dark") ? "dark" : "light");
    setReady(true);
  }, []);

  useEffect(() => {
    const restore = window.setTimeout(() => {
      void prepareMediaStorage().catch(() => {}).finally(restoreLocalData);
    }, 0);
    return () => window.clearTimeout(restore);
  }, [restoreLocalData]);

  useEffect(() => {
    if (!ready) return;
    document.documentElement.classList.toggle("dark", theme === "dark");
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {}
  }, [theme, ready]);

  // Если данные поменяли в другой вкладке, подхватываем их
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === THEME_KEY && (e.newValue === "dark" || e.newValue === "light")) setTheme(e.newValue);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  /* ---------- Текущий пользователь ---------- */
  const currentUser = users[currentUserId] ?? guestUser;
  const isModerator = authStatus === "signed-in" && currentUser.role === "moderator";

  /* ---------- Тосты и уведомления ---------- */
  const pushToast = useCallback((text: string) => {
    const id = nextId();
    setToasts((prev) => [...prev.slice(-1), { id, text }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 3600);
  }, []);

  const {
    posts, messages, notifications, accountReports, watching, tags, moderationLog,
    bookmarks: savedIds, following: followingIds, followerCounts, followingCounts, blocked: blockedUserIds, blockedBy: blockedByUserIds,
    profiles: profileDetails,
  } = social;
  const unreadCount = notifications.filter((notice) => !notice.read).length;

  const refreshSocial = useCallback(async () => {
    const request = ++syncSequence.current;
    try {
      const response = await fetch("/api/social", { cache: "no-store" });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        if (request === syncSequence.current && response.status === 401) {
          socialRef.current = emptySocial;
          setSocial(emptySocial);
          setUsers({});
          setCurrentUserId(guestUser.id);
          setSavedAccounts([]);
          setReveal(null);
          setSocialStatus("loading");
          setAuthStatus("guest");
          return;
        }
        if (request === syncSequence.current && response.status === 403) {
          setSocialError(body.error ?? "Доступ ограничен.");
          setSocialStatus("error");
          return;
        }
        throw new Error("Лента недоступна.");
      }
      const result: SocialSnapshot = await response.json();
      if (request !== syncSequence.current) return;
      const previous = new Map(socialRef.current.posts.map((post) => [post.id, post]));
      const opened = result.posts.find((post) => !post.isAnonymous && previous.get(post.id)?.isAnonymous);
      if (opened) {
        const index = nextRevealStyle.current;
        setReveal({ postId: opened.id, style: REVEAL_STYLES[index] });
        nextRevealStyle.current = (index + 1) % REVEAL_STYLES.length;
        try { localStorage.setItem(REVEAL_STYLE_KEY, REVEAL_STYLES[nextRevealStyle.current]); } catch {}
      }
      socialRef.current = result;
      setSocial(result);
      setUsers(Object.fromEntries(result.directory.map((profile) => [
        profile.id, { ...profile, image: avatarFor(profile.username) },
      ])));
      setSocialStatus("ready");
    } catch {
      if (request === syncSequence.current) setSocialStatus((status) => status === "ready" ? status : "error");
    }
  }, []);

  const invalidateSync = useCallback(() => { syncSequence.current++; }, []);
  useEffect(() => {
    if (authStatus !== "signed-in" || !ready) return;
    const poll = () => { if (!document.hidden && !pendingMutations.current) void refreshSocial(); };
    const initial = window.setTimeout(() => void refreshSocial(), 0);
    const events = new EventSource("/api/messenger/events");
    let connected = false;
    let delayed = 0;
    let lastPoll = 0;
    events.addEventListener("ready", () => { connected = true; poll(); });
    events.onerror = () => { connected = false; };
    events.onmessage = (message) => {
      const detail = JSON.parse(message.data) as {peer?:number;group?:number};
      window.dispatchEvent(new CustomEvent("secretspace-chat", {detail}));
      if (!detail.peer || delayed) return;
      delayed = window.setTimeout(() => { delayed = 0; poll(); },100);
    };
    const timer = window.setInterval(() => {
      if (!connected || Date.now()-lastPoll>=12000) {
        lastPoll=Date.now();
        poll();
      }
    }, 4500);
    window.addEventListener("focus", poll);
    window.addEventListener("online", poll);
    return () => {
      invalidateSync();
      window.clearTimeout(initial);
      events.close();
      window.clearTimeout(delayed);
      window.clearInterval(timer);
      window.removeEventListener("focus", poll);
      window.removeEventListener("online", poll);
    };
  }, [authStatus, currentUserId, invalidateSync, ready, refreshSocial]);

  const mutate = useCallback((action: string, fields: Record<string, unknown> = {}, success?: string) => {
    pendingMutations.current++;
    const operation = mutationQueue.current.then(async () => {
      try {
        const response = await fetch("/api/social", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, ...fields }),
        });
        const data: { error?: string; status?: "deleted" | "requested"; id?: number } = await response.json();
        if (!response.ok) throw new Error(data.error ?? "Действие не выполнено.");
        await refreshSocial();
        if (success) pushToast(success);
        return data;
      } catch (error) {
        pushToast(error instanceof Error ? error.message : "Действие не выполнено.");
        return undefined;
      } finally { pendingMutations.current--; }
    });
    mutationQueue.current = operation.then(() => {});
    return operation;
  }, [pushToast, refreshSocial]);

  /* ---------- Аккаунты ---------- */
  const toggleTheme = useCallback(() => setTheme((t) => (t === "light" ? "dark" : "light")), []);

  const applyAccount = useCallback(({ user, profiles, savedAccounts = [] }: AccountPayload) => {
    setSavedAccounts(savedAccounts);
    if (!user) {
      setAuthStatus("guest");
      return;
    }
    setUsers((previous) => ({
      ...previous,
      ...Object.fromEntries(profiles.map((profile) => [
        profile.id, { ...profile, image: avatarFor(profile.username) },
      ])),
    }));
    setCurrentUserId(user.id);
    setAuthStatus("signed-in");
  }, []);

  const acceptAccount = useCallback((account: AccountPayload) => {
    accountRequest.current?.abort();
    applyAccount(account);
    setEnteringAfterAuth(!window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, [applyAccount]);

  useEffect(() => {
    if (!ready || authStatus !== "loading") return;
    const controller = new AbortController();
    accountRequest.current = controller;
    fetch("/api/account", { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Account unavailable");
        const data: AccountPayload = await response.json();
        if (!controller.signal.aborted) applyAccount(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setAuthStatus("error");
      });
    return () => controller.abort();
  }, [applyAccount, authStatus, ready]);

  const signingOut = useRef(false);
  const signOut = useCallback(async () => {
    if (signingOut.current) return;
    signingOut.current = true;
    try {
      const response = await fetch("/api/account", { method: "DELETE" });
      if (!response.ok) throw new Error("Sign-out failed");
      const { user }: AccountPayload = await response.json();
      window.location.assign(new URL(user ? "/" : "/login", window.location.origin).href);
    } catch {
      signingOut.current = false;
      pushToast("Не удалось выйти. Попробуйте ещё раз.");
    }
  }, [pushToast]);

  const updateUser = useCallback(
    async (id: number, firstName: string, lastName: string, bio: string) => {
      if (id !== currentUserId || authStatus !== "signed-in") return false;
      try {
        const response = await fetch("/api/account", {
          method: "PATCH", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ firstName, lastName, bio }),
        });
        if (!response.ok) throw new Error("Profile update failed");
        applyAccount(await response.json());
        pushToast("Профиль сохранён");
        return true;
      } catch {
        pushToast("Не удалось сохранить профиль.");
        return false;
      }
    },
    [currentUserId, authStatus, applyAccount, pushToast]
  );

  const addPost: AppContextType["addPost"] = async (title, text, settings, media, tags, poll) =>
    (await mutate("createPost", { title, text, reveal: settings, tags, poll, media: media?.map(({ id }) => id) }, "Пост опубликован"))?.id;
  const editPost: AppContextType["editPost"] = async (postId, title, text) => !!await mutate("editPost", { postId, title, text });
  const deletePost: AppContextType["deletePost"] = async (postId, reason) => {
    const result = (await mutate("deletePost", { postId, reason }))?.status;
    if (result) pushToast(result === "deleted" ? "Пост удалён" : "Запрос на удаление отправлен модераторам");
    return result;
  };
  const rejectPostDeletion = (postId: number, reason: string) => void mutate("rejectPostDeletion", { postId, reason });
  const markPost = (postId: number, kind: string, enabled: boolean, success?: string) =>
    void mutate("markPost", { postId, kind, enabled }, success);
  const toggleLike = (postId: number) => markPost(postId, "like", !socialRef.current.posts.find((post) => post.id === postId)?.likedBy.includes(currentUserId));
  const toggleRepost = (postId: number) => markPost(postId, "repost", !socialRef.current.posts.find((post) => post.id === postId)?.repostedBy.includes(currentUserId));
  const toggleBookmark = (postId: number) => {
    const saved = socialRef.current.bookmarks.includes(postId);
    markPost(postId, "bookmark", !saved, saved ? "Убрано из сохранённого" : "Сохранено");
  };
  const toggleWatch = (postId: number) => {
    const saved = socialRef.current.watching.includes(postId);
    markPost(postId, "watch", !saved, saved ? "Подписка на раскрытие отменена" : "Сообщим при раскрытии");
  };
  const toggleTag = (tag: string) => void mutate("tag", { tag, enabled: !socialRef.current.tags.includes(tag) });
  const toggleFollow = (userId: number) => void mutate("follow", { userId, enabled: !socialRef.current.following.includes(userId) });
  const blockUser = (userId: number) => void mutate("block", { userId, enabled: true }, "Пользователь заблокирован");
  const unblockUser = (userId: number) => void mutate("block", { userId, enabled: false }, "Пользователь разблокирован");
  const reportUser = (userId: number, reason: string) => void mutate("reportUser", { userId, reason }, "Жалоба отправлена");
  const dismissAccountReports = (userId: number, reason: string) => void mutate("dismissAccountReports", { userId, reason });
  const addAfterword: AppContextType["addAfterword"] = async (postId, text) => !!await mutate("afterword", { postId, text });
  const sendMessage: AppContextType["sendMessage"] = async (userId, text, replyId, attachments, clientKey) =>
    !!await mutate("sendMessage", { userId, text, replyId, clientKey, media: attachments?.map(({ id }) => id) });
  const editMessage: AppContextType["editMessage"] = async (messageId, text) => !!await mutate("editMessage", { messageId, text });
  const deleteMessage = (messageId: number) => void mutate("deleteMessage", { messageId });
  const reactToMessage: AppContextType["reactToMessage"] = (messageId, reaction) => void mutate("reaction", { messageId, reaction });
  const readConversation = useCallback((userId: number) => void mutate("readConversation", { userId }), [mutate]);
  const addComment: AppContextType["addComment"] = async (postId, text, parentId) => !!await mutate("addComment", { postId, text, parentId });
  const deleteComment = (postId: number, commentId: number, reason?: string) => void mutate("deleteComment", { postId, commentId, reason });
  const reportPost = (postId: number, reason: string) => void mutate("reportPost", { postId, reason }, "Жалоба отправлена");
  const reportComment = (postId: number, commentId: number, reason: string) =>
    void mutate("reportComment", { postId, commentId, reason }, "Жалоба отправлена");
  const dismissReports = (postId: number, reason: string) => void mutate("dismissReports", { postId, reason });
  const dismissCommentReports = (postId: number, commentId: number, reason: string) =>
    void mutate("dismissCommentReports", { postId, commentId, reason });
  const markNotificationsRead = (id?: number) => void mutate("readNotice", { id });
  const updateProfileDetails: AppContextType["updateProfileDetails"] = async ({ coverUrl = "", linkUrl = "", pinnedPostId }) =>
    !!await mutate("profile", { coverUrl, linkUrl, pinnedPostId }, "Профиль сохранён");

  /* ---------- Сброс локальных данных ---------- */
  const resetData = useCallback(async () => {
    try {
      await clearMediaFiles();
      const keys = Object.keys(localStorage).filter((key) => key.startsWith(`${DRAFT_KEY}:`));
      [STORAGE_KEY, ...LEGACY_STORAGE_KEYS, FEED_PREFS_KEY, DRAFT_KEY, INTRO_KEY, ...keys]
        .forEach((key) => localStorage.removeItem(key));
    } catch {
      pushToast("Не удалось сбросить данные и медиафайлы");
      return;
    }
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/");
  }, [pushToast]);

  const value: AppContextType = {
    ready, socialStatus, socialError, preferences: social.preferences, restrictions: social.restrictions,
    setNotificationKind: (kind, enabled) => void mutate("notificationKind",{kind,enabled}),
    mutePost: (postId, enabled) => void mutate("mutePost",{postId,enabled}),
    restrictAccount: async (userId, kind, reason, hours) => !!await mutate("restrict",{userId,kind,reason,hours},"Мера применена"),
    hiddenPosts: social.hiddenPosts, downrankedTags: social.downrankedTags, reportSnapshots: social.reportSnapshots, moderationCases: social.moderationCases,
    updateModerationCase: async (kind,targetId,fields) => !!await mutate("updateModerationCase",{kind,targetId,...fields}),
    setPostHidden: async (postId,enabled)=>!!await mutate("hidePost",{postId,enabled}),
    setTagDownranked: async (tag,enabled)=>!!await mutate("downrankTag",{tag,enabled}),
    voteOnPoll: (postId,choice)=>void mutate("votePoll",{postId,choice}),
    posts, users, currentUser, isModerator, theme, savedIds, followingIds, followerCounts, followingCounts,
    blockedUserIds, blockedByUserIds, messages, accountReports, watching, tags, profileDetails, moderationLog,
    notifications, unreadCount, toasts,
    authStatus, savedAccounts, signOut, acceptAccount, enteringAfterAuth, finishAccountTransition, toggleTheme, updateUser,
    addPost, editPost, deletePost, rejectPostDeletion, toggleLike, reveal, toggleRepost, toggleBookmark, toggleFollow,
    blockUser, unblockUser, reportUser, dismissAccountReports, addAfterword, sendMessage, editMessage, deleteMessage, reactToMessage, readConversation,
    toggleWatch, toggleTag, updateProfileDetails, addComment, deleteComment, reportPost, reportComment, dismissReports, dismissCommentReports,
    markNotificationsRead, pushToast, resetData,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
