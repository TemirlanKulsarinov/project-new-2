import { NextRequest } from "next/server";
import { database } from "@/lib/server/accounts";
import { SocialError, socialActor } from "@/lib/server/social";
import { storageRequest } from "@/lib/server/socialStorage";

export async function GET(request: NextRequest, {params}: {params:Promise<{id:string}>}) {
  try {
    const actor = await socialActor(request);
    const {id} = await params;
    if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)) return new Response(null,{status:404});
    const {rows:[media]} = await database().query<{mime_type:string}>(`
      SELECT f.mime_type FROM public.social_media f
      LEFT JOIN public.posts p ON p.id=f.post_id
      LEFT JOIN public.messages m ON m.id=f.message_id
      WHERE f.id=$1 AND f.ready AND (
        (m.id IS NOT NULL AND $2 IN (m.sender_id,m.recipient_id)) OR
        EXISTS (SELECT 1 FROM public.forwarded_media x JOIN public.messages copy ON copy.id=x.message_id
          WHERE x.media_id=f.id AND $2 IN (copy.sender_id,copy.recipient_id)) OR
        (p.id IS NOT NULL AND ($3 OR NOT EXISTS (
          SELECT 1 FROM public.relationships WHERE kind='block' AND
            ((source_id=$2 AND target_id=p.author_id) OR (source_id=p.author_id AND target_id=$2))
        )))
      )
    `,[id,actor.id,actor.moderator]);
    if (!media) return new Response(null,{status:404});
    const range = request.headers.get("range");
    const result = await storageRequest(id,"GET", {range: range && /^bytes=\d*-\d*$/.test(range) ? range : undefined});
    if (!result.ok && result.status !== 416) return new Response(null,{status:result.status===404?404:502});
    const headers = new Headers({
      "Cache-Control":"private, no-store",
      "Content-Type":media.mime_type,
      "Content-Disposition":"attachment",
      "X-Content-Type-Options":"nosniff",
    });
    for (const name of ["accept-ranges","content-range"]) {
      const value = result.headers.get(name);
      if (value) headers.set(name,value);
    }
    return new Response(result.body,{status:result.status,headers});
  } catch (error) {
    if (!(error instanceof SocialError)) console.error("Media download:",error);
    return new Response(null,{status:error instanceof SocialError?error.status:500});
  }
}
