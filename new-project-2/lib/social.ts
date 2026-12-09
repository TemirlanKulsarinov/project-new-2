import type { AccountReport, AppNotification, ChatMessage, Post, User } from "@/context/AppContext";

export type RevealMode = "likes" | "time" | "public";
export type RevealSettings = { mode: RevealMode; likes?: number; minutes?: number };
export type ProfileDetails = { coverUrl?: string; linkUrl?: string; pinnedPostId?: number };
export type ModerationDecision = { id: number; targetKind: string; targetId: number; decision: string; reason: string; createdAt: number };
export type SocialStats = { registrations: number; activeAuthors: number; revealed: number; handled: number; averageReviewMinutes: number | null };
export type SocialSnapshot = {
  posts: Post[];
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
};

export const POST_EDIT_WINDOW_MS = 15 * 60_000;
export const MESSAGE_EDIT_WINDOW_MS = 10 * 60_000;
export const CHAT_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🔥"] as const;

export function hashtags(text: string) {
  return [...new Set(text.toLowerCase().match(/#[\p{L}\p{N}_]{1,40}(?![\p{L}\p{N}_])/gu) ?? [])];
}
