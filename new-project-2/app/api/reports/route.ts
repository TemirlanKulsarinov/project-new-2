import { NextRequest, NextResponse } from "next/server";
import { database } from "@/lib/server/accounts";
import { socialActor, SocialError } from "@/lib/server/social";

export async function GET(request: NextRequest) {
  const headers = {"Cache-Control":"no-store"};
  try {
    const {id} = await socialActor(request,true);
    const {rows} = await database().query(`
      SELECT receipt.id,receipt.kind,receipt.reason,receipt.created_at AS "createdAt",
        receipt.closed_at AS "closedAt",receipt.outcome,c.assignee_id IS NOT NULL AS "inReview"
      FROM public.report_receipts receipt
      LEFT JOIN public.reports r ON r.id=receipt.id
      LEFT JOIN public.moderation_cases c ON c.kind=receipt.kind
        AND c.target_id=coalesce(r.post_id,r.comment_id,r.target_account_id)
      WHERE receipt.reporter_id=$1 ORDER BY receipt.id DESC LIMIT 100
    `,[id]);
    return NextResponse.json(rows,{headers});
  } catch (error) {
    return NextResponse.json({error:"История жалоб недоступна."},{status:error instanceof SocialError ? error.status : 500,headers});
  }
}
