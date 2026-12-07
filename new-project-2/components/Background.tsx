"use client";

import { memo, useContext, useEffect, useRef } from "react";
import { AppContext } from "@/context/AppContext";

const RIBBONS = [
  { id: "r1", d: "M -200 780 C 150 980, 430 600, 770 620 S 1280 860, 1640 600", text: "SECRETSPACE", tone: "a" },
  { id: "r2", d: "M -200 90 C 280 -140, 640 300, 960 170 S 1380 -60, 1640 120", text: "KEEP IN SECRET", tone: "b" },
  { id: "r3", d: "M 300 -200 C 140 220, 560 360, 440 700 S 320 1000, 560 1100", text: "WHO ARE YOU?", tone: "a" },
  { id: "r4", d: "M 1220 -200 C 1420 220, 1020 440, 1140 760 S 1320 1000, 1120 1100", text: "NO ONE KNOWS", tone: "b" },
  { id: "r5", d: "M -200 430 C 220 560, 560 240, 900 300 S 1320 520, 1640 760", text: "DON'T TELL ANYONE", tone: "a" },
  { id: "r6", d: "M -200 540 C 260 320, 560 860, 920 640 S 1320 240, 1640 380", text: "REVEAL YOURSELF", tone: "gradient" },
];

const BULBS = ["#ffd07c", "#ff91af", "#9dfbd5"];
const hasLights = (index: number) => index === 1 || index === 4 || index === 5;

function svgImage(content: string) {
  return `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 900">${content}</svg>`
  )}`;
}

function ribbonImage(dark: boolean) {
  const gradient = '<defs><linearGradient id="ribbon"><stop stop-color="#7c3aed"/><stop offset=".5" stop-color="#d946ef"/><stop offset="1" stop-color="#f97316"/></linearGradient></defs>';
  return svgImage(gradient + RIBBONS.map(({ id, d, text, tone }, index) => {
    const ribbon = tone === "gradient" ? "url(#ribbon)" : (dark ? "#28282c" : "#17171b");
    return `<g fill="none"><path d="${d}" stroke="${dark ? "#0a0a0a" : "#f3f4f6"}" stroke-width="116"/>
      <path id="${id}" d="${d}" stroke="${ribbon}" stroke-width="84"/>
      ${hasLights(index) ? `<path d="${d}" transform="translate(0 -34)" stroke="#232c29" stroke-width="2.25"/>` : ""}
      <text fill="#fff" dy=".35em" font-family="system-ui,sans-serif" font-size="40" font-weight="900" letter-spacing="3" xml:space="preserve"><textPath href="#${id}">${`${text}  •  `.repeat(9)}</textPath></text></g>`;
  }).join(""));
}

function garlandImage(color: string, phase: number) {
  return svgImage(RIBBONS.map(({ id, d }, index) => {
    if (!hasLights(index)) return "";
    const cover = RIBBONS.slice(index + 1).map((ribbon) =>
      `<path d="${ribbon.d}" fill="none" stroke="black" stroke-width="116"/>`
    ).join("");
    return `<defs><mask id="${id}"><rect width="1440" height="900" fill="white"/>${cover}</mask></defs>
      <g mask="url(#${id})"><g transform="translate(0 -34)" fill="none" stroke-linecap="round" stroke-dasharray=".1 95.9" stroke-dashoffset="${phase * 32}">
      <path d="${d}" stroke="${color}" stroke-width="28" opacity=".22"/>
      <path d="${d}" stroke="${color}" stroke-width="16" opacity=".62"/>
      <path d="${d}" stroke="#fff7dc" stroke-width="7"/></g></g>`;
  }).join(""));
}

// Браузер растеризует эти изображения отдельно. В анимации меняются только прозрачность и смещение слоёв.
const ribbonsLight = ribbonImage(false);
const ribbonsDark = ribbonImage(true);
const garlands = BULBS.map(garlandImage);

const RibbonBackground = memo(function RibbonBackground({ revealedPostId }: { revealedPostId: number | null }) {
  const artwork = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const layer = artwork.current;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    const update = () => {
      frame = 0;
      const offset = motion.matches ? 0 : Math.sin(Math.max(0, window.scrollY) / 520) * 12;
      if (layer) layer.style.transform = `translate3d(0, ${offset.toFixed(2)}px, 0)`;
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    motion.addEventListener("change", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      motion.removeEventListener("change", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div className="ribbon-background" aria-hidden="true">
      <div className="ribbon-artwork" ref={artwork}>
        {/* eslint-disable @next/next/no-img-element */}
        <img className="ribbon-image dark:hidden" src={ribbonsLight} alt="" />
        <img className="ribbon-image hidden dark:block" src={ribbonsDark} alt="" />
        {garlands.map((src) => <img key={src} className="ribbon-image winter-lights-idle" src={src} alt="" />)}
        {revealedPostId !== null && garlands.map((src) => (
          <img key={`${revealedPostId}-${src}`} className="ribbon-image winter-lights-celebrate" src={src} alt="" />
        ))}
        {/* eslint-enable @next/next/no-img-element */}
      </div>
    </div>
  );
});

export default function Background() {
  const { revealedPostId } = useContext(AppContext);
  return <RibbonBackground revealedPostId={revealedPostId} />;
}
