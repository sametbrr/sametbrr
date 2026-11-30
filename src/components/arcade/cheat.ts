/** Konami cheat: unlimited lives for this browser session. Read by a game when a run starts. */
const KEY = "arcade-endless", EVENT = "arcade-endless";

export function isEndless() {
  try { return sessionStorage.getItem(KEY) === "1"; } catch { return false; }
}
/** Flips the cheat and returns the new state. */
export function toggleEndless() {
  const on = !isEndless();
  try { if (on) sessionStorage.setItem(KEY, "1"); else sessionStorage.removeItem(KEY); } catch {}
  window.dispatchEvent(new Event(EVENT));
  return on;
}
export function subscribeEndless(notify: () => void) {
  window.addEventListener(EVENT, notify);
  return () => window.removeEventListener(EVENT, notify);
}
