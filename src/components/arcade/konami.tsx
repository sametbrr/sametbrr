"use client";

import { useEffect, useState } from "react";
import { track } from "@/lib/analytics";
import { playSound } from "@/lib/sound";
import { toggleEndless } from "./cheat";

const CODE = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "KeyB", "KeyA"];
const SYMBOLS = ["↑", "↑", "↓", "↓", "←", "→", "←", "→", "B", "A"];
/** Keys typed before the progress strip appears and the arrows stop scrolling the page. */
const VISIBLE_FROM = 3;

/**
 * Easter egg: ↑ ↑ ↓ ↓ ← → ← → B A anywhere on the site switches unlimited lives on for the
 * arcade (typing it again switches it off). It lasts until the tab is closed.
 */
export function KonamiCode({ english }: { english: boolean }) {
  const [at, setAt] = useState(0);
  const [result, setResult] = useState<"on" | "off" | "">("");
  useEffect(() => {
    let keys: string[] = [], idle: ReturnType<typeof setTimeout> | undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target;
      if (el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      // During a run these keys are the controls; the code is typed before pressing start.
      if (document.querySelector('.arcade-screen[data-playing="true"]')) return;
      keys = [...keys, e.code].slice(-CODE.length);
      // Longest start of the code that the latest keys spell, so a stray extra ↑ doesn't reset it.
      let typed = keys.length;
      while (typed > 0 && !keys.slice(-typed).every((key, i) => key === CODE[i])) typed--;
      if (typed >= VISIBLE_FROM && e.code.startsWith("Arrow")) e.preventDefault();
      clearTimeout(idle);
      setAt(typed);
      setResult("");
      if (typed < CODE.length) {
        idle = setTimeout(() => { keys = []; setAt(0); }, 4000);
        return;
      }
      keys = [];
      const on = toggleEndless();
      playSound(on ? "success" : "toggle");
      track("arcade-cheat", { on });
      setResult(on ? "on" : "off");
      idle = setTimeout(() => { setAt(0); setResult(""); }, 3200);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(idle);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  if (at < VISIBLE_FROM) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-[220] flex justify-center px-4">
      <p role="status" className="glass flex items-center gap-2.5 rounded-full px-5 py-2.5 font-mono text-sm">
        {result ? (
          <span className={result === "on" ? "text-ghost" : "text-fg-muted"}>
            {result === "on" ? (english ? "♥ ∞ Unlimited lives on" : "♥ ∞ Sınırsız can açık") : english ? "Unlimited lives off" : "Sınırsız can kapalı"}
          </span>
        ) : (
          SYMBOLS.map((symbol, i) => (
            <span key={i} aria-hidden className={i < at ? "text-ghost" : "text-fg-subtle"}>
              {symbol}
            </span>
          ))
        )}
      </p>
    </div>
  );
}
