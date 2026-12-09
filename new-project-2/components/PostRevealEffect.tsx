import type { CSSProperties } from "react";

const colors = ["#ffd886", "#fc77df", "#b995ff", "#78e9fa", "#fff0c2"];

export function RevealBadge() {
  return <span role="status" className="post-reveal-badge">Автор раскрыт</span>;
}

export default function PostRevealEffect() {
  return (
    <span className="post-reveal-effects" aria-hidden="true">
      <span className="post-reveal-wash" />
      <span className="post-reveal-rays" />
      <span className="post-reveal-ring" />
      <span className="post-reveal-ring post-reveal-ring-echo" />
      {Array.from({ length: 22 }, (_, index) => {
        const angle = index * Math.PI * 2 / 22;
        const radius = 56 + (index * 31) % 68;
        return (
          <i key={index} style={{
            "--x": `${Math.round(Math.cos(angle) * radius + 18)}px`,
            "--y": `${Math.round(Math.sin(angle) * radius + 12)}px`,
            "--delay": `${(index % 7) * 29}ms`,
            "--spark": colors[index % colors.length],
          } as CSSProperties} />
        );
      })}
    </span>
  );
}
