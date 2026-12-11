import type { AccountReport, AppNotification, ChatMessage, Post, User } from "@/context/AppContext";

export type RevealMode = "likes" | "time" | "public";
export type RevealSettings = { mode: RevealMode; likes?: number; minutes?: number };
export type ProfileDetails = { coverUrl?: string; linkUrl?: string; pinnedPostId?: number };
export type ModerationCase = {kind:"post"|"comment"|"account";targetId:number;assigneeId:number|null;urgent:boolean};
export type ModerationDecision = { id: number; targetKind: string; targetId: number; decision: string; reason: string; createdAt: number };
export type SocialStats = { registrations: number; activeAuthors: number; revealed: number; handled: number; averageReviewMinutes: number | null };
export type SocialSnapshot = {
  posts: Post[];
  hiddenPosts: number[];
  downrankedTags: string[];
  reportSnapshots: ReportSnapshot[];
  preferences: { disabled: PreferenceKind[]; mutedPosts: number[] };
  restrictions: AccountRestriction[];
  directory: Omit<User, "image">[];
  messages: ChatMessage[];
  notifications: AppNotification[];
  accountReports: AccountReport[];
  watching: number[];
  bookmarks: number[];
  following: number[];
  followerCounts: Record<number, number>;
  followingCounts: Record<number, number>;
  blocked: number[];
  blockedBy: number[];
  tags: string[];
  profiles: Record<number, ProfileDetails>;
  moderationLog: ModerationDecision[];
  moderationCases: ModerationCase[];
};

export const POST_EDIT_WINDOW_MS = 15 * 60_000;
export const MESSAGE_EDIT_WINDOW_MS = 10 * 60_000;
export const CHAT_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🔥"] as const;

export function hashtags(text: string) {
  return [...new Set(text.toLowerCase().match(/#[\p{L}\p{N}_]{1,40}(?![\p{L}\p{N}_])/gu) ?? [])];
}

export const preferenceKinds = ["reveal", "comment", "mention", "message"] as const;
export type PreferenceKind = typeof preferenceKinds[number];
export const restrictionLabels = { warning: "Предупреждение", posts: "Ограничение публикаций", messages: "Ограничение переписки", ban: "Блокировка аккаунта" } as const;
export type RestrictionKind = keyof typeof restrictionLabels;
export type AccountRestriction = { id: number; userId: number; kind: RestrictionKind; reason: string; createdAt: number; endsAt: number | null; liftedAt?: number | null };

export const MAX_POST_TAGS = 8;

export function normalizePostTag(value: string) {
  const tag = value.trim().toLowerCase().replace(/^#/, "");
  return /^[\p{L}\p{N}_]{1,40}$/u.test(tag) ? `#${tag}` : undefined;
}

export function postHashtags({ title, body, tags = [] }: Pick<Post, "title" | "body" | "tags">) {
  return [...new Set([...tags, ...hashtags(`${title} ${body}`)])];
}

export type PollInput = { question: string; options: string[] };
export type PostPoll = PollInput & { votes: number[]; choice: number | null };
export type ReportSnapshot = { id: number; postId: number; commentId: number | null; title: string; body: string; reason: string; createdAt: number; open: boolean };
export type AppealRecord = {
  id: number; username: string; kind: RestrictionKind; reason: string; createdAt: string;
  endsAt: string | null; liftedAt: string | null; message: string | null;
  decision: "accepted" | "rejected" | null; response: string | null;
};
