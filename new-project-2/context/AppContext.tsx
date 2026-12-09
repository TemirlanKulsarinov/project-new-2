"use client";
import type { FileAttachment } from "@/lib/mediaStore";
import React, {
  createContext,
  useState,
  useEffect,
  useLayoutEffect,
  useCallback,
  useMemo,
  useRef,
  ReactNode,
} from "react";
import { clearMediaFiles, deleteMediaFiles, prepareMediaStorage } from "@/lib/mediaStore";
import type { PostMedia } from "@/lib/mediaStore";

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
}

const REVEAL_STYLES = ["prism", "sunburst", "comet"] as const;
const REVEAL_STYLE_KEY = "secretspace-reveal-style";
export type RevealStyle = typeof REVEAL_STYLES[number];

export const POST_EDIT_WINDOW_MS = 15 * 60 * 1000;

export interface Post {
  id: number;
  userId: number;
  title: string;
  body: string;
  likes: number;
  likedBy: number[]; // кто из пользователей поставил лайк
  isAnonymous: boolean;
  revealLikes: number;
  createdAt: number;
  comments: Comment[];
  reports: Report[];
  media: PostMedia[];
  repostedBy: number[];
  deletionRequested?: boolean;
}

export type NotificationType = "reveal" | "comment" | "report";

export interface AppNotification {
  id: number;
  userId: number; // получатель
  type: NotificationType;
  postId: number;
  commentId?: number;
  fromUserId?: number;
  createdAt: number;
  read: boolean;
}

export const MESSAGE_EDIT_WINDOW_MS = 10 * 60 * 1000;

export const CHAT_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🔥"] as const;

export interface ChatMessage {
  id: number;
  fromUserId: number;
  toUserId: number;
  text: string;
  createdAt: number;
  attachments?: FileAttachment[];
  replyToId?: number;
  editedAt?: number;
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
const isDemoUser = (id: number) => Number.isInteger(id) && id >= 1 && id <= 10;
const guestUser: User = { id: 0, username: "", firstName: "", lastName: "", image: "", bio: "" };

/* ------------------------------ Контекст ------------------------------ */

interface AppContextType {
  ready: boolean;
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
  blockedUserIds: number[];
  blockedByUserIds: number[];
  messages: ChatMessage[];
  accountReports: AccountReport[];
  notifications: AppNotification[]; // только для текущего пользователя
  unreadCount: number;
  toasts: ToastItem[];
  toggleTheme: () => void;
  updateUser: (id: number, firstName: string, lastName: string, bio: string) => Promise<boolean>;
  addPost: (title: string, body: string, revealLikes: number, media?: PostMedia[]) => number;
  editPost: (id: number, title: string, body: string) => boolean;
  deletePost: (id: number) => "deleted" | "requested" | undefined;
  rejectPostDeletion: (id: number) => void;
  toggleLike: (postId: number) => void;
  reveal: { postId: number; style: RevealStyle } | null;
  toggleRepost: (postId: number) => void;
  toggleBookmark: (postId: number) => void;
  toggleFollow: (userId: number) => void;
  blockUser: (userId: number) => void;
  unblockUser: (userId: number) => void;
  reportUser: (userId: number, reason: string) => void;
  dismissAccountReports: (userId: number) => void;
  sendMessage: (userId: number, text: string, replyToId?: number, attachments?: FileAttachment[]) => boolean;
  editMessage: (id: number, text: string) => boolean;
  deleteMessage: (id: number) => void;
  reactToMessage: (id: number, reaction: typeof CHAT_REACTIONS[number]) => void;
  addComment: (postId: number, text: string) => void;
  deleteComment: (postId: number, commentId: number) => void;
  reportPost: (postId: number, reason: string) => void;
  reportComment: (postId: number, commentId: number, reason: string) => void;
  dismissReports: (postId: number) => void;
  dismissCommentReports: (postId: number, commentId: number) => void;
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

interface SavedState {
  posts?: Partial<Post>[];
  users?: Record<string, Partial<User>>;
  notifications?: AppNotification[];
  bookmarks?: Record<string, number[]>;
  following?: Record<string, number[]>;
  blockedUsers?: Record<string, number[]>;
  messages?: ChatMessage[];
  accountReports?: AccountReport[];
}

// Жалобы в старом формате были просто списком id
const normalizeReports = (value: unknown): Report[] => {
  if (!Array.isArray(value)) return [];
  return value
    .map((r): Report | null => {
      if (typeof r === "number") return { userId: r, reason: "Не указана", createdAt: Date.now() };
      if (r && typeof r === "object" && typeof (r as Report).userId === "number") {
        const x = r as Partial<Report> & { userId: number };
        return { userId: x.userId, reason: x.reason ?? "Не указана", createdAt: x.createdAt ?? Date.now() };
      }
      return null;
    })
    .filter((r): r is Report => r !== null && !isDemoUser(r.userId));
};

type AccountProfile = Omit<User, "image">;
type AccountPayload = { user: AccountProfile | null; profiles: AccountProfile[]; savedAccounts: AccountProfile[] };

export function AppProvider({ children }: { children: ReactNode }) {
  const [posts, setPosts] = useState<Post[]>([]);
  const [users, setUsers] = useState<Record<number, User>>({});
  const [currentUserId, setCurrentUserId] = useState<number>(guestUser.id);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [bookmarks, setBookmarks] = useState<Record<number, number[]>>({});
  const [following, setFollowing] = useState<Record<number, number[]>>({});
  const [blockedUsers, setBlockedUsers] = useState<Record<number, number[]>>({});
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [accountReports, setAccountReports] = useState<AccountReport[]>([]);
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

  // Актуальные значения для действий, у которых есть побочные эффекты
  const postsRef = useRef(posts);
  const usersRef = useRef(users);
  const bookmarksRef = useRef(bookmarks);
  useLayoutEffect(() => {
    postsRef.current = posts;
    usersRef.current = users;
    bookmarksRef.current = bookmarks;
  }, [posts, users, bookmarks]);

  /* ---------- Загрузка сохранённых данных ---------- */
  const restoreLocalData = useCallback(() => {
    try {
      const savedStyle = localStorage.getItem(REVEAL_STYLE_KEY);
      const savedIndex = REVEAL_STYLES.findIndex((style) => style === savedStyle);
      nextRevealStyle.current = Math.max(savedIndex, 0);
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        // Сброс старых публикаций, аккаунтов и черновиков при переходе на чистую базу.
        Object.keys(localStorage)
          .filter((key) => key === DRAFT_KEY || key.startsWith(`${DRAFT_KEY}:`))
          .forEach((key) => localStorage.removeItem(key));
      }
      LEGACY_STORAGE_KEYS.forEach((key) => localStorage.removeItem(key));
      if (raw) {
        const saved = JSON.parse(raw) as SavedState;

        const merged: Record<number, User> = {};
        for (const [key, su] of Object.entries(saved.users ?? {})) {
          const id = Number(key);
          if (!isDemoUser(id) && su.username && su.firstName && su.lastName) {
            merged[id] = {
              id,
              username: su.username,
              firstName: su.firstName,
              lastName: su.lastName,
              bio: su.bio ?? "",
              image: avatarFor(su.username),
            };
          }
        }
        setUsers(merged);

        const restoredPostIds = new Set<number>();
        if (Array.isArray(saved.posts)) {
          const restored = saved.posts
            .filter((p): p is Partial<Post> & { id: number; userId: number } =>
              typeof p.id === "number" && typeof p.userId === "number" && !!merged[p.userId]
            )
            .map(
              (p): Post => ({
                id: p.id,
                userId: p.userId,
                title: p.title ?? "",
                body: p.body ?? "",
                likes: Math.max(0, (p.likes ?? 0) - (Array.isArray(p.likedBy) ? p.likedBy.filter(isDemoUser).length : 0)),
                likedBy: Array.isArray(p.likedBy) ? p.likedBy.filter((id) => !isDemoUser(id)) : [],
                isAnonymous: p.isAnonymous ?? true,
                revealLikes: p.revealLikes ?? 5,
                createdAt: typeof p.createdAt === "number" ? p.createdAt : Date.now(),
                comments: Array.isArray(p.comments)
                  ? p.comments
                      .filter((c) => !!merged[c.userId])
                      .map((c) => ({ ...c, reports: normalizeReports((c as Partial<Comment>).reports) }))
                  : [],
                reports: normalizeReports(p.reports),
                deletionRequested: p.deletionRequested === true,
                media: Array.isArray(p.media)
                  ? p.media.filter((item): item is PostMedia =>
                      !!item &&
                      typeof item.id === "string" &&
                      typeof item.name === "string" &&
                      typeof item.mimeType === "string" &&
                      typeof item.size === "number" &&
                      (item.kind === "image" || item.kind === "video" || item.kind === "audio")
                    )
                  : [],
                repostedBy: Array.isArray(p.repostedBy)
                  ? p.repostedBy.filter((id): id is number => typeof id === "number" && !!merged[id])
                  : [],
              })
            );
          restored.forEach(({ id }) => restoredPostIds.add(id));
          setPosts(restored);
        }
        if (Array.isArray(saved.notifications)) {
          setNotifications(saved.notifications.filter((item) =>
            restoredPostIds.has(item.postId) && !isDemoUser(item.userId) &&
            (item.fromUserId === undefined || !isDemoUser(item.fromUserId))
          ));
        }
        if (saved.bookmarks && typeof saved.bookmarks === "object") {
          const b: Record<number, number[]> = {};
          for (const [key, list] of Object.entries(saved.bookmarks)) {
            if (!isDemoUser(Number(key)) && Array.isArray(list)) b[Number(key)] = list.filter((id) => restoredPostIds.has(id));
          }
          setBookmarks(b);
        }
        if (saved.following && typeof saved.following === "object") {
          const restored: Record<number, number[]> = {};
          for (const [key, list] of Object.entries(saved.following)) {
            const userId = Number(key);
            if (!merged[userId] || !Array.isArray(list)) continue;
            restored[userId] = [...new Set(
              list.filter((id): id is number => typeof id === "number" && id !== userId && !!merged[id])
            )];
          }
          setFollowing(restored);
        }
        if (saved.blockedUsers && typeof saved.blockedUsers === "object") {
          const restored: Record<number, number[]> = {};
          for (const [key, list] of Object.entries(saved.blockedUsers)) {
            const userId = Number(key);
            if (!merged[userId] || !Array.isArray(list)) continue;
            restored[userId] = [...new Set(
              list.filter((id): id is number => typeof id === "number" && id !== userId && !!merged[id])
            )];
          }
          setBlockedUsers(restored);
        }
        if (Array.isArray(saved.messages)) {
          setMessages(
            saved.messages
              .filter((message): message is ChatMessage =>
                !!message &&
                typeof message.id === "number" &&
                typeof message.fromUserId === "number" &&
                typeof message.toUserId === "number" &&
                message.fromUserId !== message.toUserId &&
                !!merged[message.fromUserId] &&
                !!merged[message.toUserId] &&
                typeof message.text === "string" &&
                typeof message.createdAt === "number"
              )
              .map((message) => ({
                ...message,
                text: message.text.trim().slice(0, 1000),
                attachments: Array.isArray(message.attachments) ? message.attachments.filter((file) =>
                  file && typeof file.id === "string" && typeof file.name === "string" &&
                  typeof file.mimeType === "string" && typeof file.size === "number"
                ) : undefined,
              }))
              .filter((message) => message.text.length > 0 || message.attachments?.length)
          );
        }
        if (Array.isArray(saved.accountReports)) {
          setAccountReports(
            saved.accountReports.filter((report) =>
              !!report &&
              typeof report.reporterId === "number" &&
              typeof report.targetUserId === "number" &&
              report.reporterId !== report.targetUserId &&
              !!merged[report.reporterId] &&
              !!merged[report.targetUserId] &&
              typeof report.reason === "string" &&
              typeof report.createdAt === "number"
            )
          );
        }
      }
    } catch {
      // повреждённые данные игнорируем, остаются значения по умолчанию
    }
    // Берём тему, уже применённую до первого кадра в layout.
    setTheme(document.documentElement.classList.contains("dark") ? "dark" : "light");
    setReady(true);
  }, []);

  useEffect(() => {
    const restore = window.setTimeout(() => {
      void prepareMediaStorage().catch(() => {}).finally(restoreLocalData);
    }, 0);
    return () => window.clearTimeout(restore);
  }, [restoreLocalData]);

  /* ---------- Сохранение: любое изменение сразу уходит в localStorage ---------- */
  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          posts,
          users,
          notifications,
          bookmarks,
          following,
          blockedUsers,
          messages,
          accountReports,
        })
      );
    } catch {
      // хранилище переполнено или недоступно
    }
  }, [posts, users, notifications, bookmarks, following, blockedUsers, messages, accountReports, ready]);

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

  const addNotification = useCallback((n: Omit<AppNotification, "id" | "createdAt" | "read">) => {
    setNotifications((prev) => [{ ...n, id: nextId(), createdAt: Date.now(), read: false }, ...prev].slice(0, 100));
  }, []);

  const myNotifications = useMemo(
    () => notifications.filter((n) => n.userId === currentUserId && posts.some((p) => p.id === n.postId)),
    [notifications, currentUserId, posts]
  );
  const unreadCount = myNotifications.filter((n) => !n.read).length;

  const markNotificationsRead = useCallback(
    (id?: number) => {
      setNotifications((prev) =>
        prev.map((n) => (n.userId === currentUserId && (id === undefined || n.id === id) ? { ...n, read: true } : n))
      );
    },
    [currentUserId]
  );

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

  /* ---------- Публикации ---------- */
  const addPost = useCallback(
    (title: string, body: string, revealLikes: number, media: PostMedia[] = []) => {
      const id = nextId();
      const newPost: Post = {
        id,
        userId: currentUserId,
        title,
        body,
        likes: 0,
        likedBy: [],
        isAnonymous: true,
        revealLikes,
        createdAt: Date.now(),
        comments: [],
        reports: [],
        media,
        repostedBy: [],
      };
      setPosts((prev) => [newPost, ...prev]);
      pushToast(`Пост опубликован анонимно. Автор раскроется после ${revealLikes} лайков`);
      return id;
    },
    [currentUserId, pushToast]
  );

  const editPost = useCallback((id: number, title: string, body: string) => {
    const target = postsRef.current.find((post) => post.id === id);
    const age = Date.now() - (target?.createdAt ?? 0);
    if (!target || target.userId !== currentUserId || age < 0 || age >= POST_EDIT_WINDOW_MS) return false;
    const nextTitle = title.trim();
    const nextBody = body.trim();
    if (!nextTitle || !nextBody || nextTitle.length > 80 || nextBody.length > 600) return false;
    setPosts((previous) => previous.map((post) =>
      post.id === id ? { ...post, title: nextTitle, body: nextBody } : post
    ));
    return true;
  }, [currentUserId]);

  // Удалить пост может его автор или модератор
  const deletePost = useCallback(
    (id: number) => {
      const target = postsRef.current.find((post) => post.id === id);
      if (!target || !(target.userId === currentUserId || isModerator)) return;
      if (target.userId === currentUserId && Date.now() - target.createdAt >= POST_EDIT_WINDOW_MS) {
        if (target.deletionRequested) return;
        setPosts((prev) => prev.map((post) => post.id === id ? { ...post, deletionRequested: true } : post));
        pushToast("Запрос на удаление отправлен модераторам");
        return "requested" as const;
      }
      setPosts((prev) => prev.filter((post) => post.id !== id));
      void deleteMediaFiles(target.media).catch(() => {
        pushToast("Пост удалён, но не удалось очистить его медиафайлы");
      });
      pushToast("Пост удалён");
      return "deleted" as const;
    },
    [currentUserId, isModerator, pushToast]
  );

  const rejectPostDeletion = useCallback((id: number) => {
    if (!isModerator) return;
    setPosts((prev) => prev.map((post) =>
      post.id === id && post.userId !== currentUserId && post.deletionRequested
        ? { ...post, deletionRequested: false } : post
    ));
  }, [currentUserId, isModerator]);

  // Лайк можно поставить и снять. Автор не может лайкать свой пост,
  // иначе он сам раскрывал бы свою анонимность.
  const toggleLike = useCallback(
    (postId: number) => {
      const target = postsRef.current.find((p) => p.id === postId);
      if (!target || target.userId === currentUserId) return;
      const liked = target.likedBy.includes(currentUserId);
      const reveals = !liked && target.isAnonymous && target.likes + 1 >= target.revealLikes;

      setPosts((prev) =>
        prev.map((p) => {
          if (p.id !== postId) return p;
          return {
            ...p,
            likes: liked ? Math.max(0, p.likes - 1) : p.likes + 1,
            likedBy: liked ? p.likedBy.filter((id) => id !== currentUserId) : [...p.likedBy, currentUserId],
            // раскрытый пост уже не станет анонимным снова
            isAnonymous: reveals ? false : p.isAnonymous,
          };
        })
      );

      if (reveals) {
        addNotification({ userId: target.userId, type: "reveal", postId });
        const index = nextRevealStyle.current;
        setReveal({ postId, style: REVEAL_STYLES[index] });
        nextRevealStyle.current = (index + 1) % REVEAL_STYLES.length;
        try {
          localStorage.setItem(REVEAL_STYLE_KEY, REVEAL_STYLES[nextRevealStyle.current]);
        } catch {
          // Чередуем эффекты в текущей вкладке, даже если хранилище недоступно.
        }
      }
    },
    [currentUserId, addNotification]
  );

  const toggleRepost = useCallback(
    (postId: number) => {
      const target = postsRef.current.find((post) => post.id === postId);
      if (!target) return;
      const reposted = target.repostedBy.includes(currentUserId);
      setPosts((prev) =>
        prev.map((post) =>
          post.id === postId
            ? {
                ...post,
                repostedBy: reposted
                  ? post.repostedBy.filter((userId) => userId !== currentUserId)
                  : [currentUserId, ...post.repostedBy],
              }
            : post
        )
      );
      pushToast(reposted ? "Репост отменён" : "Пост добавлен в ваши репосты");
    },
    [currentUserId, pushToast]
  );

  /* ---------- Сохранённое (у каждого пользователя свой список) ---------- */
  const toggleBookmark = useCallback(
    (postId: number) => {
      const list = bookmarksRef.current[currentUserId] ?? [];
      const saved = list.includes(postId);
      setBookmarks((prev) => {
        const mine = prev[currentUserId] ?? [];
        return { ...prev, [currentUserId]: saved ? mine.filter((id) => id !== postId) : [postId, ...mine] };
      });
      pushToast(saved ? "Убрано из сохранённого" : "Сохранено");
    },
    [currentUserId, pushToast]
  );

  const savedIds = useMemo(
    () => (bookmarks[currentUserId] ?? []).filter((id) => posts.some((p) => p.id === id)),
    [bookmarks, currentUserId, posts]
  );

  /* ---------- Подписки ---------- */
  const followingIds = useMemo(() => following[currentUserId] ?? [], [following, currentUserId]);
  const followerCounts = useMemo(() => {
    const counts: Record<number, number> = {};
    Object.values(following).forEach((ids) => {
      ids.forEach((id) => {
        counts[id] = (counts[id] ?? 0) + 1;
      });
    });
    return counts;
  }, [following]);
  const blockedUserIds = useMemo(() => blockedUsers[currentUserId] ?? [], [blockedUsers, currentUserId]);
  const blockedByUserIds = useMemo(
    () => Object.entries(blockedUsers)
      .filter(([id, ids]) => Number(id) !== currentUserId && ids.includes(currentUserId))
      .map(([id]) => Number(id)),
    [blockedUsers, currentUserId]
  );

  const toggleFollow = useCallback(
    (userId: number) => {
      if (userId === currentUserId || !users[userId] || blockedUserIds.includes(userId) || blockedByUserIds.includes(userId)) return;
      const alreadyFollowing = (following[currentUserId] ?? []).includes(userId);
      setFollowing((prev) => {
        const mine = prev[currentUserId] ?? [];
        return {
          ...prev,
          [currentUserId]: alreadyFollowing ? mine.filter((id) => id !== userId) : [userId, ...mine],
        };
      });
      pushToast(alreadyFollowing ? "Вы отписались" : `Вы подписались на @${users[userId].username}`);
    },
    [blockedByUserIds, blockedUserIds, currentUserId, following, pushToast, users]
  );

  const blockUser = useCallback(
    (userId: number) => {
      if (userId === currentUserId || !users[userId]) return;
      setBlockedUsers((prev) => {
        const mine = prev[currentUserId] ?? [];
        return mine.includes(userId) ? prev : { ...prev, [currentUserId]: [userId, ...mine] };
      });
      setFollowing((prev) => ({
        ...prev,
        [currentUserId]: (prev[currentUserId] ?? []).filter((id) => id !== userId),
      }));
      pushToast(`@${users[userId].username} заблокирован`);
    },
    [currentUserId, pushToast, users]
  );

  const unblockUser = useCallback(
    (userId: number) => {
      setBlockedUsers((prev) => ({
        ...prev,
        [currentUserId]: (prev[currentUserId] ?? []).filter((id) => id !== userId),
      }));
      pushToast("Пользователь разблокирован");
    },
    [currentUserId, pushToast]
  );

  const reportUser = useCallback(
    (userId: number, reason: string) => {
      if (
        userId === currentUserId ||
        !users[userId] ||
        !reason ||
        accountReports.some((report) => report.reporterId === currentUserId && report.targetUserId === userId)
      ) return;
      setAccountReports((prev) => [
        ...prev,
        { reporterId: currentUserId, targetUserId: userId, reason, createdAt: Date.now() },
      ]);
      pushToast("Жалоба на профиль отправлена модератору");
    },
    [accountReports, currentUserId, pushToast, users]
  );

  const dismissAccountReports = useCallback(
    (userId: number) => {
      if (!isModerator) return;
      setAccountReports((prev) => prev.filter((report) => report.targetUserId !== userId));
      pushToast("Жалобы на профиль рассмотрены");
    },
    [isModerator, pushToast]
  );

  const sendMessage = useCallback(
    (userId: number, text: string, replyToId?: number, attachments?: FileAttachment[]) => {
      const clean = text.trim().slice(0, 1000);
      if (userId === currentUserId || !users[userId] || (!clean && !attachments?.length)) return false;
      if (blockedUserIds.includes(userId) || blockedByUserIds.includes(userId)) {
        pushToast("Нельзя отправить сообщение: один из пользователей заблокирован");
        return false;
      }
      setMessages((prev) => [
        ...prev,
        {
          id: nextId(), fromUserId: currentUserId, toUserId: userId, text: clean, createdAt: Date.now(), attachments,
          replyToId: prev.some((message) => message.id === replyToId && isInConversation(message, currentUserId, userId))
            ? replyToId : undefined,
        },
      ]);
      return true;
    },
    [blockedByUserIds, blockedUserIds, currentUserId, pushToast, users]
  );

  const editMessage = useCallback((id: number, value: string) => {
    const text = value.trim().slice(0, 1000);
    const target = messages.find((message) => message.id === id && message.fromUserId === currentUserId);
    if ((!text && !target?.attachments?.length) || !target || blockedUserIds.includes(target.toUserId) || blockedByUserIds.includes(target.toUserId)) {
      return false;
    }
    const editedAt = Date.now();
    if (editedAt >= target.createdAt + MESSAGE_EDIT_WINDOW_MS) return false;
    setMessages((prev) => prev.map((message) => message.id === id && message.fromUserId === currentUserId
      ? { ...message, text, editedAt } : message));
    return true;
  }, [blockedByUserIds, blockedUserIds, currentUserId, messages]);

  const deleteMessage = useCallback((id: number) => {
    const target = messages.find((message) => message.id === id && message.fromUserId === currentUserId);
    if (!target) return;
    setMessages((prev) => prev.filter((message) => message.id !== id || message.fromUserId !== currentUserId));
    void deleteMediaFiles(target.attachments ?? []).catch(() => pushToast("Не удалось очистить вложения сообщения"));
  }, [currentUserId, messages, pushToast]);

  const reactToMessage = useCallback((id: number, reaction: typeof CHAT_REACTIONS[number]) => {
    if (!CHAT_REACTIONS.includes(reaction)) return;
    setMessages((prev) => prev.map((message) => {
      if (message.id !== id) return message;
      if (message.fromUserId !== currentUserId && message.toUserId !== currentUserId) return message;
      const peer = message.fromUserId === currentUserId ? message.toUserId : message.fromUserId;
      if (blockedUserIds.includes(peer) || blockedByUserIds.includes(peer)) return message;
      const reactions = { ...message.reactions };
      if (reactions[currentUserId] === reaction) delete reactions[currentUserId];
      else reactions[currentUserId] = reaction;
      return { ...message, reactions };
    }));
  }, [blockedByUserIds, blockedUserIds, currentUserId]);

  /* ---------- Комментарии ---------- */
  const addComment = useCallback(
    (postId: number, text: string) => {
      const clean = text.trim().slice(0, 300);
      if (!clean) return;
      const target = postsRef.current.find((p) => p.id === postId);
      if (!target) return;
      const comment: Comment = { id: nextId(), userId: currentUserId, text: clean, createdAt: Date.now(), reports: [] };
      setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, comments: [...p.comments, comment] } : p)));
      if (target.userId !== currentUserId) {
        addNotification({ userId: target.userId, type: "comment", postId, commentId: comment.id, fromUserId: currentUserId });
      }
    },
    [currentUserId, addNotification]
  );

  // Удалить комментарий может его автор, автор поста или модератор
  const deleteComment = useCallback(
    (postId: number, commentId: number) => {
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? {
                ...p,
                comments: p.comments.filter(
                  (c) => c.id !== commentId || !(c.userId === currentUserId || isModerator || p.userId === currentUserId)
                ),
              }
            : p
        )
      );
    },
    [currentUserId, isModerator]
  );

  /* ---------- Жалобы на посты и комментарии ---------- */
  const notifyModerators = useCallback(
    (postId: number, commentId?: number) => {
      Object.values(usersRef.current)
        .filter((u) => u.role === "moderator" && u.id !== currentUserId)
        .forEach((m) => addNotification({ userId: m.id, type: "report", postId, commentId, fromUserId: currentUserId }));
    },
    [currentUserId, addNotification]
  );

  const reportPost = useCallback(
    (postId: number, reason: string) => {
      const target = postsRef.current.find((p) => p.id === postId);
      if (!target || target.userId === currentUserId || target.reports.some((r) => r.userId === currentUserId)) return;
      const report: Report = { userId: currentUserId, reason, createdAt: Date.now() };
      setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, reports: [...p.reports, report] } : p)));
      notifyModerators(postId);
      pushToast("Жалоба на пост отправлена модератору");
    },
    [currentUserId, notifyModerators, pushToast]
  );

  const reportComment = useCallback(
    (postId: number, commentId: number, reason: string) => {
      const target = postsRef.current.find((p) => p.id === postId);
      const comment = target?.comments.find((c) => c.id === commentId);
      if (!target || !comment || comment.userId === currentUserId || comment.reports.some((r) => r.userId === currentUserId)) return;
      const report: Report = { userId: currentUserId, reason, createdAt: Date.now() };
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? { ...p, comments: p.comments.map((c) => (c.id === commentId ? { ...c, reports: [...c.reports, report] } : c)) }
            : p
        )
      );
      notifyModerators(postId, commentId);
      pushToast("Жалоба на комментарий отправлена модератору");
    },
    [currentUserId, notifyModerators, pushToast]
  );

  const dismissReports = useCallback(
    (postId: number) => {
      if (!isModerator) return;
      setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, reports: [] } : p)));
      pushToast("Жалобы на пост отклонены");
    },
    [isModerator, pushToast]
  );

  const dismissCommentReports = useCallback(
    (postId: number, commentId: number) => {
      if (!isModerator) return;
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId ? { ...p, comments: p.comments.map((c) => (c.id === commentId ? { ...c, reports: [] } : c)) } : p
        )
      );
      pushToast("Жалобы на комментарий отклонены");
    },
    [isModerator, pushToast]
  );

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

  const value = useMemo<AppContextType>(
    () => ({
      ready, posts, users, currentUser, isModerator, theme, savedIds, followingIds, followerCounts,
      blockedUserIds, blockedByUserIds, messages, accountReports,
      notifications: myNotifications, unreadCount, toasts,
      authStatus, savedAccounts, signOut, acceptAccount, enteringAfterAuth, finishAccountTransition, toggleTheme, updateUser,
      addPost, editPost, deletePost, rejectPostDeletion, toggleLike, reveal, toggleRepost, toggleBookmark, toggleFollow,
      blockUser, unblockUser, reportUser, dismissAccountReports, sendMessage, editMessage, deleteMessage, reactToMessage,
      addComment, deleteComment,
      reportPost, reportComment, dismissReports, dismissCommentReports,
      markNotificationsRead, pushToast, resetData,
    }),
    [
      ready, posts, users, currentUser, isModerator, theme, savedIds, followingIds, followerCounts,
      blockedUserIds, blockedByUserIds, messages, accountReports,
      myNotifications, unreadCount, toasts,
      authStatus, savedAccounts, signOut, acceptAccount, enteringAfterAuth, finishAccountTransition, toggleTheme, updateUser,
      addPost, editPost, deletePost, rejectPostDeletion, toggleLike, reveal, toggleRepost, toggleBookmark, toggleFollow,
      blockUser, unblockUser, reportUser, dismissAccountReports, sendMessage, editMessage, deleteMessage, reactToMessage,
      addComment, deleteComment,
      reportPost, reportComment, dismissReports, dismissCommentReports,
      markNotificationsRead, pushToast, resetData,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
