"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AppContext } from "@/context/AppContext";
import { messenger } from "@/lib/messenger";
import { primaryBtn } from "@/lib/ui";

type Signal = {
  id: string; caller: string; offer: string; answer: string | null;
  video: boolean; endedAt: string | null; expiresAt: string;
};
type Session = { id: string; outgoing: boolean; video: boolean; label: string };
const CallContext = createContext<(peer: number, label: string, video: boolean) => void>(() => {});
export const useChatCall = () => useContext(CallContext);

async function gather(connection: RTCPeerConnection, description: RTCSessionDescriptionInit) {
  await connection.setLocalDescription(description);
  if (connection.iceGatheringState !== "complete") await new Promise<void>(resolve => {
    const done = () => {
      window.clearTimeout(timeout);
      connection.removeEventListener("icegatheringstatechange", changed);
      resolve();
    };
    const changed = () => { if (connection.iceGatheringState === "complete") done(); };
    const timeout = window.setTimeout(done, 8000);
    connection.addEventListener("icegatheringstatechange", changed);
  });
  const sdp = connection.localDescription?.sdp;
  if (!sdp || connection.signalingState === "closed") throw new Error("Не удалось подготовить звонок.");
  if (!sdp.includes("a=candidate:")) throw new Error("Сеть не предоставила маршрут для звонка. Для этой сети может потребоваться TURN.");
  return sdp;
}

export default function ChatCalls({ children }: { children: ReactNode }) {
  const { ready, currentUser } = useContext(AppContext);
  return <Calls key={currentUser.id} ready={ready} enabled={currentUser.id > 0}>{children}</Calls>;
}

function Calls({ children, ready, enabled }: { children: ReactNode; ready: boolean; enabled: boolean }) {
  const connection = useRef<RTCPeerConnection>(null);
  const stream = useRef<MediaStream>(null);
  const sessionRef = useRef<Session>(null);
  const localVideo = useRef<HTMLVideoElement>(null);
  const remoteVideo = useRef<HTMLVideoElement>(null);
  const remoteStream = useRef<MediaStream>(null);
  const mounted = useRef(false);
  const requesting = useRef(false);
  const [session, setSession] = useState<Session>();
  const [incoming, setIncoming] = useState<Signal>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [muted, setMuted] = useState(false);

  const release = () => {
    connection.current?.close();
    connection.current = null;
    stream.current?.getTracks().forEach(track => track.stop());
    stream.current = null;
    remoteStream.current = null;
  };

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      release();
      if (sessionRef.current) void messenger("", { action: "endCall", call: sessionRef.current.id }).catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (!ready || !enabled) return;
    const controller = new AbortController();
    let pending = false;
    const poll = async () => {
      if (pending || requesting.current) return;
      pending = true;
      try {
        const current = sessionRef.current;
        const signal = await messenger<Signal | null>(`?call=${current?.id ?? ""}`, undefined, controller.signal);
        if (controller.signal.aborted || sessionRef.current !== current || requesting.current) return;
        if (!current) {
          setIncoming(signal ?? undefined);
          return;
        }
        if (!signal || signal.endedAt || !signal.answer && Date.parse(signal.expiresAt) <= Date.now()) {
          release();
          sessionRef.current = null;
          setSession(undefined);
          setStatus("Звонок завершён.");
        } else if (current.outgoing && signal.answer && connection.current?.signalingState === "have-local-offer") {
          await connection.current.setRemoteDescription({ type: "answer", sdp: signal.answer });
        }
      } catch {
        if (!controller.signal.aborted && connection.current?.connectionState === "failed") setStatus("Не удалось установить соединение.");
      } finally { pending = false; }
    };
    void poll();
    const timer = window.setInterval(poll, 1800);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [ready, enabled]);

  useEffect(() => {
    if (localVideo.current) localVideo.current.srcObject = stream.current;
    if (remoteVideo.current) remoteVideo.current.srcObject = remoteStream.current;
  }, [session]);

  const connect = async (video: boolean) => {
    if (!navigator.mediaDevices || !window.RTCPeerConnection) throw new Error("Звонки требуют HTTPS и поддерживаемого браузера.");
    const iceServers = await messenger<RTCIceServer[]>("?ice");
    const local = await navigator.mediaDevices.getUserMedia({ audio: true, video });
    if (!mounted.current) {
      local.getTracks().forEach(track => track.stop());
      throw new Error("Чат закрыт.");
    }
    stream.current = local;
    const pc = new RTCPeerConnection({ iceServers });
    connection.current = pc;
    local.getTracks().forEach(track => pc.addTrack(track,local));
    pc.ontrack = event => {
      remoteStream.current = event.streams[0] ?? new MediaStream([event.track]);
      if (remoteVideo.current) remoteVideo.current.srcObject = remoteStream.current;
    };
    pc.onconnectionstatechange = () => {
      if (connection.current !== pc) return;
      if (pc.connectionState === "connected") setStatus("Соединение установлено");
      if (pc.connectionState === "failed") setStatus("Не удалось установить соединение. Для этой сети может потребоваться TURN.");
      if (pc.connectionState === "disconnected") setStatus("Восстанавливаем соединение…");
    };
    return pc;
  };

  const launch = async (video: boolean, label: string, other: { peer: number } | Signal) => {
    if (requesting.current || sessionRef.current) return;
    requesting.current = true;
    setBusy(true);
    setMuted(false);
    setStatus("");
    try {
      const pc = await connect(video);
      const outgoing = "peer" in other;
      let id: string;
      if (outgoing) {
        const sdp = await gather(pc, await pc.createOffer());
        ({ id } = await messenger<{id: string}>("", { action: "startCall", peer: other.peer, video, sdp }));
      } else {
        id = other.id;
        await pc.setRemoteDescription({ type: "offer", sdp: other.offer });
        const sdp = await gather(pc, await pc.createAnswer());
        await messenger("", { action: "answerCall", call: id, sdp });
      }
      if (!mounted.current) {
        void messenger("", { action: "endCall", call: id }).catch(() => {});
        return;
      }
      const next = { id, outgoing, label, video };
      sessionRef.current = next;
      setSession(next);
      setIncoming(undefined);
      setStatus(pc.connectionState === "connected" ? "Соединение установлено" : outgoing ? "Ожидаем ответа…" : "Подключаемся…");
    } catch (cause) {
      release();
      if (mounted.current) setStatus(cause instanceof Error ? cause.message : "Проверьте микрофон и камеру.");
    } finally {
      requesting.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  return <CallContext.Provider value={(peer,label,video) => void launch(video,label,{ peer })}>
    {children}
    {(incoming || session || status || busy) && <aside className="surface-enter fixed inset-x-3 bottom-4 z-50 mx-auto max-w-md space-y-2 rounded-2xl border border-purple-200 bg-white p-4 shadow-xl dark:border-purple-800 dark:bg-neutral-900"
      aria-label="Звонок">
      {incoming && !session && <>
        <p className="font-semibold">{incoming.video ? "Видеозвонок" : "Аудиозвонок"} от @{incoming.caller}</p>
        <div className="flex gap-3">
          <button className={primaryBtn} disabled={busy} onClick={() => void launch(incoming.video, incoming.caller, incoming)}>Ответить</button>
          <button type="button" disabled={busy} onClick={() => {
            const id = incoming.id;
            setIncoming(undefined);
            void messenger("", { action: "endCall", call: id }).catch(() => setStatus("Не удалось отклонить звонок."));
          }}>Отклонить</button>
        </div>
      </>}
      {session && <>
        <p className="font-semibold">@{session.label}</p>
        <div className={session.video ? "relative" : "sr-only"}>
          <video ref={remoteVideo} autoPlay playsInline className="aspect-video w-full rounded-xl bg-black" />
          {session.video && <video ref={localVideo} autoPlay muted playsInline className="absolute right-2 top-2 w-24 rounded-md bg-black" />}
        </div>
        <div className="flex flex-wrap gap-3 text-sm">
          <button type="button" aria-pressed={muted} onClick={() => {
            stream.current?.getAudioTracks().forEach(track => { track.enabled = muted; });
            setMuted(!muted);
          }}>{muted ? "Включить микрофон" : "Выключить микрофон"}</button>
          <button type="button" className="font-semibold text-red-600" onClick={() => {
            release();
            sessionRef.current = null;
            setSession(undefined);
            setStatus("");
            void messenger("", { action: "endCall", call: session.id }).catch(() => setStatus("Не удалось отправить сигнал завершения."));
          }}>Завершить</button>
        </div>
      </>}
      {(busy || status) && <p role="status" className="text-sm">{busy ? "Подключаем устройства…" : status}</p>}
      {!busy && !session && !incoming && <button type="button" onClick={() => setStatus("")}>Закрыть</button>}
    </aside>}
  </CallContext.Provider>;
}
