"use client";

import { useEffect, useRef, useState } from "react";

export function VoicePreview({ file }: { file: File }) {
  const player = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    if (player.current) player.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return <audio ref={player} controls aria-label="Прослушать голосовое" className="max-w-full" />;
}

export default function VoiceMessage({ disabled, onFile, onError }: {
  disabled: boolean;
  onFile: (file: File) => void;
  onError: (message: string) => void;
}) {
  const recorder = useRef<MediaRecorder>(null);
  const stream = useRef<MediaStream>(null);
  const active = useRef(true);
  const timer = useRef<number>(undefined);
  const [recording, setRecording] = useState(false);
  const [requesting, setRequesting] = useState(false);

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      window.clearTimeout(timer.current);
      stream.current?.getTracks().forEach(track => track.stop());
    };
  }, []);

  const start = async () => {
    setRequesting(true);
    try {
      if (!navigator.mediaDevices || !window.MediaRecorder) throw new Error();
      const input = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!active.current) {
        input.getTracks().forEach(track => track.stop());
        return;
      }
      stream.current = input;
      const next = new MediaRecorder(input);
      const chunks: Blob[] = [];
      next.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      next.onstop = () => {
        window.clearTimeout(timer.current);
        input.getTracks().forEach(track => track.stop());
        stream.current = null;
        recorder.current = null;
        if (!active.current) return;
        setRecording(false);
        const type = next.mimeType.split(";")[0];
        const extension = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
        const file = new File(chunks, `Голосовое сообщение.${extension}`, { type });
        if (file.size && file.size <= 10 * 1024 * 1024) onFile(file);
        else onError("Не удалось сохранить запись до 10 МБ.");
      };
      recorder.current = next;
      next.start();
      setRecording(true);
      timer.current = window.setTimeout(() => {
        if (next.state === "recording") next.stop();
      }, 120000);
    } catch {
      stream.current?.getTracks().forEach(track => track.stop());
      if (active.current) onError("Разрешите доступ к микрофону и проверьте поддержку записи в браузере.");
    } finally {
      if (active.current) setRequesting(false);
    }
  };

  return <button type="button" disabled={requesting || disabled && !recording}
    className="rounded-full border px-3 py-2 text-xs font-semibold disabled:opacity-50"
    onClick={() => recording ? recorder.current?.stop() : void start()}>
    {recording ? "Остановить запись" : requesting ? "Подключаем микрофон…" : "Голосовое"}
  </button>;
}
