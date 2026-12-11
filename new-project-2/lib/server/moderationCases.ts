import type { PoolClient } from "pg";
import type { ModerationCase } from "@/lib/social";
import { SocialError } from "@/lib/server/social";

export type CaseKind = ModerationCase["kind"];
const lockKeys = {post:-1,comment:-2,account:-3};

export async function lockModerationCase(client: PoolClient,kind:CaseKind,target:number) {
  await client.query("SELECT pg_advisory_xact_lock($1,$2)",[lockKeys[kind],target]);
}

export async function enforceCaseOwner(client: PoolClient,actor:number,kind:CaseKind,target:number) {
  await lockModerationCase(client,kind,target);
  const {rows:[item]} = await client.query<{assignee_id:number}>(
    "SELECT c.assignee_id FROM public.moderation_cases c JOIN public.accounts a ON a.id=c.assignee_id AND a.role='moderator' WHERE c.kind=$1 AND c.target_id=$2",
    [kind,target],
  );
  if (item && item.assignee_id!==actor) throw new SocialError("Жалобу уже рассматривает другой модератор.",409);
}
