import type { CSSProperties } from "react";

const paths = [[-14, -38], [18, -54], [60, -30], [88, -5], [72, 38], [37, 49], [-12, 36]];

export default function PostRevealEffect() {
  return (
    <>
      <span role="status" className="sr-only">Автор раскрыт</span>
      <span className="post-reveal-effects" aria-hidden="true">
        <span className="post-reveal-rays" />
        {paths.map(([x, y], index) => (
          <i key={index} style={{ "--x": `${x}px`, "--y": `${y}px`, "--delay": `${index * 42}ms` } as CSSProperties} />
        ))}
      </span>
    </>
  );
}
