"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { breakStage, ringOnce } from "@/lib/patates/alarm";

const KEY = "patates-cuvali-v1", CLOSED = "patates-notice-closed";
/** Fired once when a Pato break runs out while this page is open; the game player pauses on it. */
const BREAK_OVER = "pato-break-over";
type Break = { end: number; unit: number; closed: boolean };

/** The running Pato break, read straight from its saved state (no schema: this ships with the arcade). */
function readBreak(): Break | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || "null");
    if (s?.phase !== "break" || typeof s.end !== "number") return null;
    return { end: s.end, unit: s.settings?.demo ? 1000 : 60_000, closed: sessionStorage.getItem(CLOSED) === String(s.end) };
  } catch {
    return null;
  }
}

/**
 * Arcade side of a Pato break: a small countdown while the break runs, then an alarm and a
 * prompt to go back. Follows the game into fullscreen, where the rest of the page is hidden.
 */
export function BreakNotice({ english, patoHref }: { english: boolean; patoHref: string }) {
  const [rest, setRest] = useState<Break | null>(null);
  const [now, setNow] = useState(0);
  const [host, setHost] = useState<Element | null>(null);

  useEffect(() => {
    const tick = () => {
      setRest(readBreak());
      setNow(Date.now());
      setHost(document.fullscreenElement);
    };
    const first = setTimeout(tick, 0), timer = setInterval(tick, 1000);
    document.addEventListener("fullscreenchange", tick);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("fullscreenchange", tick);
    };
  }, []);

  const end = rest?.end ?? 0, unit = rest?.unit ?? 60_000;
  const over = end > 0 && now >= end;
  const stage = over ? breakStage(end, now, unit) : -1;
  useEffect(() => {
    if (stage >= 0) ringOnce(`break:${end}:${stage}`);
  }, [end, stage]);
  // A game in progress is paused at the moment the break runs out, never when the page opens on a break already over.
  const running = useRef(0);
  useEffect(() => {
    if (!end || !now) return;
    if (!over) running.current = end;
    else if (running.current === end) { running.current = 0; window.dispatchEvent(new Event(BREAK_OVER)); }
  }, [end, now, over]);

  // A break left unanswered for half an hour is yesterday's news, not something to nag about.
  if (!rest || !now || rest.closed || now - end > 30 * unit) return null;

  const seconds = Math.max(0, Math.ceil(((end - now) / unit) * 60));
  const clock = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  const close = () => {
    try { sessionStorage.setItem(CLOSED, String(end)); } catch {}
    setRest({ ...rest, closed: true });
  };

  const node = (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[210] flex justify-center px-4">
      {over ? (
        <div role="alert" className="pointer-events-auto flex items-center gap-3 rounded-full bg-primary py-2 pr-2 pl-5 text-sm text-on-primary shadow-2xl">
          <span className="font-medium">{english ? "Break's over. Pato is waiting." : "Mola bitti. Pato seni bekliyor."}</span>
          <Link href={patoHref} data-umami-event="pato-return" className="rounded-full bg-on-primary px-4 py-1.5 font-medium text-primary">
            {english ? "Back to Pato" : "Pato'ya dön"}
          </Link>
          <button type="button" onClick={close} aria-label={english ? "Dismiss" : "Kapat"} className="grid size-8 place-items-center rounded-full text-lg leading-none hover:bg-on-primary/15">
            ×
          </button>
        </div>
      ) : (
        <Link href={patoHref} className="pointer-events-auto rounded-full border border-line-strong bg-void/95 px-4 py-2 font-mono text-xs text-fg shadow-lg backdrop-blur">
          {english ? "Pato break" : "Pato molası"} · <span className="tabular-nums">{clock}</span>
        </Link>
      )}
    </div>
  );
  return host ? createPortal(node, host) : node;
}
