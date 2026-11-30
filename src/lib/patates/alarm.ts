import { scheduleSound } from "@/lib/sound";

const LAST = "patates-last-reminder";
/** Minutes after a break has ended at which the alarm rings again while nobody has answered. */
const BREAK_NAGS = [0, 1, 2, 5, 10];

/** Index of the latest break reminder already due, or -1 while the break is still running. */
export const breakStage = (end: number, now: number, unit: number) => BREAK_NAGS.filter((m) => now >= end + m * unit).length - 1;

/** Soft two-note heads-up shortly before a session ends. */
export function chime() {
  scheduleSound("ting", 0);
  scheduleSound("ting", 0.22, 1.25);
}

/** Three rising calls over about four seconds: long enough to notice from across the room. */
export function alarm() {
  for (let round = 0; round < 3; round++) for (let note = 0; note < 3; note++) scheduleSound("ting", round * 1.5 + note * 0.24, 1 + note * 0.25);
}

/** Rings for an event once across every open tab (the Pato page and the arcade both listen). */
export function ringOnce(event: string, ring: () => void = alarm) {
  const once = async () => {
    try {
      if (localStorage.getItem(LAST) === event) return;
      localStorage.setItem(LAST, event);
    } catch {}
    ring();
  };
  if (navigator.locks) void navigator.locks.request("patates-reminder", once);
  else void once();
}
