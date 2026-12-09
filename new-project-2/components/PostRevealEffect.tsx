import type { CSSProperties } from "react";
import type { RevealStyle } from "@/context/AppContext";

const sparkColors: Record<RevealStyle, string[]> = {
  prism: ["#ffd886", "#fc77df", "#b995ff", "#78e9fa", "#fff0c2"],
  sunburst: ["#fff0aa", "#ffd25c", "#ff973b", "#ffe5ae"],
  comet: ["#dffaff", "#63ccff", "#a7a8ff", "#79fae4"],
};

export function RevealBadge() {
  return <span role="status" className="post-reveal-badge">Автор раскрыт</span>;
}

export default function PostRevealEffect({ style }: { style: RevealStyle }) {
  const colors = sparkColors[style];
  const count = style === "prism" ? 22 : 18;
  return (
    <span className="post-reveal-effects" aria-hidden="true">
      <span className="post-reveal-wash" />
      <span className="post-reveal-rays" />
      <span className="post-reveal-ring" />
      <span className="post-reveal-ring post-reveal-ring-echo" />
      {Array.from({ length: count }, (_, index) => {
        const angle = index * Math.PI * 2 / count;
        const radius = 56 + (index * 31) % 68;
        const x = style === "comet" ? 55 + index * 10 : Math.cos(angle) * radius + 18;
        const y = style === "comet" ? -32 + (index * 21) % 84 : Math.sin(angle) * radius + 12;
        return (
          <i key={index} style={{
            "--x": `${Math.round(x)}px`,
            "--y": `${Math.round(y)}px`,
            "--delay": `${style === "comet" ? index * 20 : (index % 7) * 29}ms`,
            "--spark": colors[index % colors.length],
          } as CSSProperties} />
        );
      })}
    </span>
  );
}
