import type { NextRequest } from "next/server";
import { getAccountId, profileIdOffset, SESSION_COOKIE } from "@/lib/server/accounts";
import { subscribeChat } from "@/lib/server/chatEvents";
import { SocialError, socialActor } from "@/lib/server/social";

export async function GET(request: NextRequest) {
  if (["cross-site","same-site"].includes(request.headers.get("sec-fetch-site") ?? "")) return new Response(null,{status:403});
  try {
    const actor = await socialActor(request);
    const token = request.cookies.get(SESSION_COOKIE)?.value;
    const encoder = new TextEncoder();
    let unsubscribe: (()=>void) | undefined;
    let heartbeat: ReturnType<typeof setInterval> | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let close = () => {};
    let closed = false;
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        close = () => {
          if (closed) return;
          closed = true;
          unsubscribe?.();
          clearInterval(heartbeat);
          clearTimeout(timeout);
          request.signal.removeEventListener("abort",close);
          controller.close();
        };
        request.signal.addEventListener("abort",close,{once:true});
        if (request.signal.aborted) { close(); return; }
        try {
          unsubscribe = await subscribeChat(actor.id,{
            signal: ({peer,group}) => {
              if (!closed) controller.enqueue(encoder.encode(`data: ${JSON.stringify({peer:peer ? peer+profileIdOffset : undefined,group})}\n\n`));
            },
            end: close,
          });
          if (closed) { unsubscribe(); return; }
          controller.enqueue(encoder.encode("event: ready\ndata: {}\n\n"));
          heartbeat = setInterval(()=>{
            void getAccountId(token).then(id=>{
              if (closed) return;
              if (id !== actor.id) close();
              else controller.enqueue(encoder.encode(": ping\n\n"));
            }).catch(close);
          },15000);
          timeout = setTimeout(close,55000);
        } catch { close(); }
      },
      cancel() {
        closed = true;
        // After cancellation the stream controller is already closed.
        unsubscribe?.();
        clearInterval(heartbeat);
        clearTimeout(timeout);
        request.signal.removeEventListener("abort",close);
      },
    });
    return new Response(stream,{headers:{
      "Content-Type":"text/event-stream","Cache-Control":"private, no-cache, no-transform",
      "X-Accel-Buffering":"no",
    }});
  } catch (error) {
    return new Response(null,{status:error instanceof SocialError ? error.status : 503});
  }
}
