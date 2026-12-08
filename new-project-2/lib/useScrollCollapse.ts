"use client";

import { useEffect, useState } from "react";

export function useScrollCollapse(enabled = true) {
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let anchor = Math.max(0, window.scrollY);
    const onScroll = () => {
      const y = Math.max(0, window.scrollY);
      if (y <= 72 || y <= anchor - 8) {
        setCollapsed(false);
      } else if (y >= anchor + 8) {
        setCollapsed(true);
      } else {
        return;
      }
      anchor = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [enabled]);

  return [enabled && collapsed, setCollapsed] as const;
}
