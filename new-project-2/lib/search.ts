import type { User } from "@/context/AppContext";

export function userSearchTerms(query: string) {
  return query.trim().toLowerCase().split(/\s+/).map((term) => term.replace(/^@/, "")).filter(Boolean);
}

export function matchesUser(user: User, terms: string[]) {
  const name = `${user.username} ${user.firstName} ${user.lastName}`.toLowerCase();
  return terms.every((term) => name.includes(term));
}
