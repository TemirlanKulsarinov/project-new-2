"use client";

import { memo, useContext, useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { AppContext } from "@/context/AppContext";

const RIBBONS = [
  { id: "r1", speed: 0.28, d: "M -200 780 C 150 980, 430 600, 770 620 S 1280 860, 1640 600", text: "SECRETSPACE", tone: "a" },
  { id: "r2", speed: -0.24, d: "M -200 90 C 280 -140, 640 300, 960 170 S 1380 -60, 1640 120", text: "KEEP IN SECRET", tone: "b" },
  { id: "r3", speed: 0.2, d: "M 300 -200 C 140 220, 560 360, 440 700 S 320 1000, 560 1100", text: "WHO ARE YOU?", tone: "a" },
  { id: "r4", speed: -0.22, d: "M 1220 -200 C 1420 220, 1020 440, 1140 760 S 1320 1000, 1120 1100", text: "NO ONE KNOWS", tone: "b" },
  { id: "r5", speed: 0.26, d: "M -200 430 C 220 560, 560 240, 900 300 S 1320 520, 1640 760", text: "DON'T TELL ANYONE", tone: "a" },
  { id: "r6", speed: -0.32, d: "M -200 540 C 260 320, 560 860, 920 640 S 1320 240, 1640 380", text: "REVEAL YOURSELF", tone: "gradient" },
];

const BULBS = ["#ffd07c", "#ff91af", "#9dfbd5"];
const letteringClass = "fill-white [font-family:system-ui,sans-serif] text-[40px] font-black tracking-[3px] whitespace-pre";
const repeat = (text: string) => `${text}  •  `;
const hasLights = (index: number) => index === 1 || index === 4 || index === 5;

function svgImage(content: string) {
  return `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 900">${content}</svg>`
  )}`;
}

function ribbonImage(dark: boolean) {
  const gradient = '<defs><linearGradient id="ribbon"><stop stop-color="#7c3aed"/><stop offset=".5" stop-color="#d946ef"/><stop offset="1" stop-color="#f97316"/></linearGradient></defs>';
  return svgImage(gradient + RIBBONS.map(({ d, tone }, index) => {
    const ribbon = tone === "gradient" ? "url(#ribbon)" : (dark ? "#28282c" : "#17171b");
    return `<g fill="none"><path d="${d}" stroke="${dark ? "#0a0a0a" : "#f3f4f6"}" stroke-width="116"/>
      <path d="${d}" stroke="${ribbon}" stroke-width="84"/>
      ${hasLights(index) ? `<path d="${d}" transform="translate(0 -34)" stroke="#232c29" stroke-width="2.25"/>` : ""}
    </g>`;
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

// Тела лент и гирлянды остаются отдельными изображениями. Надписи двигаются своим слоем.
const ribbonsLight = ribbonImage(false);
const ribbonsDark = ribbonImage(true);
const garlands = BULBS.map(garlandImage);

const RibbonBackground = memo(function RibbonBackground({ revealedPostId, autoplay }: { revealedPostId: number | null; autoplay: boolean }) {
  const artwork = useRef<HTMLDivElement>(null);
  const textPaths = useRef<(SVGTextPathElement | null)[]>([]);
  const textSamples = useRef<(SVGTextElement | null)[]>([]);
  const autoplayEnabled = useRef(autoplay);
  const requestFrame = useRef<(() => void) | null>(null);

  useEffect(() => {
    const layer = artwork.current;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let active = true;
    const scrollPosition = () => motion.matches ? 0 : Math.max(0, window.scrollY);
    let current = scrollPosition();
    let periods: number[] = [];
    let travel = 0;
    let velocity = autoplayEnabled.current && !motion.matches ? 0.034 : 0;
    let previousTime: number | undefined;

    const render = () => {
      if (layer) layer.style.transform = `translate3d(0, ${(Math.sin(current / 520) * 12).toFixed(2)}px, 0)`;
      RIBBONS.forEach(({ speed }, index) => {
        const path = textPaths.current[index];
        const period = periods[index];
        if (!path || !period) return;
        const phase = (((current * 0.55 + travel) * speed) % period + period) % period;
        const offset = (phase - period).toFixed(2);
        if (path.getAttribute("startOffset") !== offset) path.setAttribute("startOffset", offset);
      });
    };

    const measure = () => {
      if (!active) return;
      periods = textSamples.current.map((sample) => sample?.getComputedTextLength() ?? 0);
      render();
    };

    const update = (time: number) => {
      frame = 0;
      const delta = previousTime === undefined ? 1000 / 60 : Math.min(time - previousTime, 40);
      const target = scrollPosition();
      const distance = target - current;
      current = motion.matches || Math.abs(distance) < 0.35
        ? target : current + distance * (1 - Math.exp(-delta / 145));

      const targetVelocity = autoplayEnabled.current && !motion.matches ? 0.034 : 0;
      velocity = motion.matches || Math.abs(velocity - targetVelocity) < 0.0002
        ? targetVelocity : velocity + (targetVelocity - velocity) * (1 - Math.exp(-delta / 220));
      travel += velocity * delta;
      render();

      const moving = velocity !== 0 || current !== target;
      previousTime = moving ? time : undefined;
      if (moving) frame = requestAnimationFrame(update);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    requestFrame.current = onScroll;
    measure();
    if (autoplayEnabled.current && !motion.matches) onScroll();
    void document.fonts?.ready.then(measure);
    window.addEventListener("scroll", onScroll, { passive: true });
    motion.addEventListener("change", onScroll);
    return () => {
      active = false;
      requestFrame.current = null;
      window.removeEventListener("scroll", onScroll);
      motion.removeEventListener("change", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    autoplayEnabled.current = autoplay;
    requestFrame.current?.();
  }, [autoplay]);

  return (
    <div className="ribbon-background" aria-hidden="true">
      <div className="ribbon-artwork" ref={artwork}>
        {/* eslint-disable @next/next/no-img-element */}
        <img className="ribbon-image dark:hidden" src={ribbonsLight} alt="" />
        <img className="ribbon-image hidden dark:block" src={ribbonsDark} alt="" />
        {/* eslint-enable @next/next/no-img-element */}
        <svg className="ribbon-image ribbon-lettering" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice">
          <defs>
            {RIBBONS.map(({ id, d }, index) => (
              <g key={id}>
                <path id={`letters-${id}`} d={d} />
                <mask id={`letters-mask-${id}`} maskUnits="userSpaceOnUse" x="0" y="0" width="1440" height="900">
                  <rect width="1440" height="900" fill="white" />
                  {RIBBONS.slice(index + 1).map((upper) => (
                    <path key={upper.id} d={upper.d} fill="none" stroke="black" strokeWidth="116" />
                  ))}
                </mask>
              </g>
            ))}
          </defs>
          {RIBBONS.map(({ id, text }, index) => (
            <g key={id} className={letteringClass}>
              <text ref={(node) => { textSamples.current[index] = node; }} visibility="hidden">{repeat(text)}</text>
              <text dy=".35em" mask={`url(#letters-mask-${id})`}>
                <textPath ref={(node) => { textPaths.current[index] = node; }} href={`#letters-${id}`}>
                  {repeat(text).repeat(9)}
                </textPath>
              </text>
            </g>
          ))}
        </svg>
        {/* eslint-disable @next/next/no-img-element */}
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
  const { reveal } = useContext(AppContext);
  const pathname = usePathname();
  return <RibbonBackground revealedPostId={reveal?.postId ?? null} autoplay={pathname === "/login" || pathname === "/register"} />;
}
