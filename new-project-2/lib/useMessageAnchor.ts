"use client";

import { useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";

export function useMessageAnchor() {
  const params = useSearchParams();
  const value = Number(params.get("message"));
  return Number.isInteger(value) && value > 0 && value <= 2147483647 ? value : null;
}

export function useScrollToMessage(id: number | null, available: boolean) {
  const last = useRef<number | null>(null);
  useEffect(() => {
    if (!id) {last.current=null;return;}
    if (!available || last.current === id) return;
    const frame = requestAnimationFrame(() => {
      const message = document.getElementById(`chat-message-${id}`);
      if (!message) return;
      last.current = id;
      message.scrollIntoView({block:"center",behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"});
    });
    return () => cancelAnimationFrame(frame);
  },[id,available]);
}
