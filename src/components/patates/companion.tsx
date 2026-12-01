"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { BackLink } from "@/components/ui/primitives";
import { useRouter } from "next/navigation";
import Image from "next/image";
import QRCode from "qrcode";
import { useTheme } from "@/components/ui/theme";
import { COUNTED, day, dayPlan, fresh, journey, minute, reminderOffsets, rhythmOf, rhythms, stateSchema, transition, type Action, type FocusState, type RhythmKey, type Settings } from "@/lib/patates/state";
import { settleDisconnect } from "@/lib/patates/recovery";
import { alarm, breakStage, chime, ringOnce } from "@/lib/patates/alarm";
import { isSoundOn, setSoundOn, subscribeSound } from "@/lib/sound";
import styles from "./patates.module.css";

const KEY = "patates-cuvali-v1", ROOM = "patates-cuvali-room", DEVICE = "patates-cuvali-device";
const PENDING = "patates-pending-cancellations", INTRO = "patates-intro";
/** Quick demo is a development aid; the live site never offers it. */
const DEV = process.env.NODE_ENV === "development";
type Packet = { state: FocusState; revision: number; now: number; pushReady: boolean; publicKey?: string; token?: string };
type PipAPI = { requestWindow: (options: { width: number; height: number }) => Promise<Window> };
/** True the first time a key is recorded with this value; used for once-only lines. */
function firstTime(store: string, key: string, value = "1") {
  try {
    const all = JSON.parse(localStorage.getItem(store) || "{}");
    if (all[key] === value) return false;
    all[key] = value; localStorage.setItem(store, JSON.stringify(all)); return true;
  } catch { return false; }
}
function localState() { try { return stateSchema.parse(JSON.parse(localStorage.getItem(KEY) || "null")); } catch { return fresh(); } }
const ICONS = {
  window: "M3 4h18v16H3zM12 12h7v6h-7z", back: "m12 5-7 7 7 7M5 12h15",
  sound: "M4 10v4h3l5 4V6L7 10H4zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11",
  bell: "M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16zM10 21h4",
  phone: "M9.2 2.5h5.6A2.2 2.2 0 0 1 17 4.7v14.6a2.2 2.2 0 0 1-2.2 2.2H9.2A2.2 2.2 0 0 1 7 19.3V4.7a2.2 2.2 0 0 1 2.2-2.2zM11 18.5h2",
  reset: "M4.5 12a7.5 7.5 0 1 0 2.4-5.5M4 4.5V9h4.5", edit: "M4 20h4L19.5 8.5l-4-4L4 16v4zM13.5 6.5l4 4", home: "M4 20V10l8-5 8 5v10H4zm5 0v-6h6v6M12 5V2",
  desk: "M4 5h16v10H4zM9 19h6M12 15v4", walk: "M13 3.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zM9.5 9.5 7 11v3M10 21l2-6-2.5-2.5 1-4.5 3 2.5 3 1M12.5 15.5l3 1.5 1 4",
  game: "M7 8h10a4 4 0 0 1 4 4v2a3 3 0 0 1-5.4 1.8L15 15H9l-.6.8A3 3 0 0 1 3 14v-2a4 4 0 0 1 4-4zM8 10.5v3M6.5 12h3M15.5 12h.01M17.5 12h.01",
  snooze: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4l2.5 2", share: "M12 15V4M8 7.5 12 4l4 3.5M5 12v7h14v-7",
};
function Icon({ name }: { name: keyof typeof ICONS }) {
  return <svg viewBox="0 0 24 24" className={styles.icon} aria-hidden><path d={ICONS[name]} /></svg>;
}
type Game = { href: string; title: string };
export function Companion({ english, others, games = [] }: { english: boolean; others?: ReactNode; games?: Game[] }) {
  const theme = useTheme(), router = useRouter();
  const t = useCallback((tr: string, en: string) => english ? en : tr, [english]);
  const [state, setState] = useState<FocusState>(() => fresh());
  const [now, setNow] = useState(0), [ready, setReady] = useState(false);
    const [message, setMessage] = useState("");
  const [paired, setPaired] = useState(false), [connection, setConnection] = useState("local");
  const [busy, setBusy] = useState(false), [pairUrl, setPairUrl] = useState(""), [qr, setQr] = useState("");
  const [push, setPush] = useState(false), [pushReady, setPushReady] = useState(false), [enabled, setEnabled] = useState(false);
  const [pip, setPip] = useState<Window | null>(null), [pipSupported, setPipSupported] = useState(false);
  const [move, setMove] = useState("");
  // The rhythm screen: "first" on the very first visit, "open" whenever the page opens before a session, "edit" from the card's icon.
  const [setup, setSetup] = useState<"" | "first" | "open" | "edit">(""), [ask, setAsk] = useState(false), [custom, setCustom] = useState(false);
  const [pop, setPop] = useState<"" | "sound" | "screen" | "phone" | "reset">(""), [perm, setPerm] = useState<string>("default");
  const soundOn = useSyncExternalStore(subscribeSound, isSoundOn, () => true);
  const ref = useRef(state), room = useRef(""), revision = useRef(0), offset = useRef(0), generation = useRef(0);
  const sending = useRef(false), handled = useRef(""), lastTap = useRef<number[]>([]);
  const storageAvailable = useRef(true), moveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const stageRef = useRef<HTMLDivElement>(null);
  const say = (text: string) => setMessage(text);
  const save = useCallback((s: FocusState) => {
    // Read the clock together with the state, so a fresh block never renders against a stale "now".
    ref.current = s; setState(s); setNow(Date.now() + offset.current);
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { storageAvailable.current = false; setMessage(t("Depolama kullanılamıyor. Bu sayfayı açık tut.", "Storage is unavailable. Keep this page open.")); }
  }, [t]);
  const accept = useCallback((p: Packet) => {
    if (!stateSchema.safeParse(p.state).success) throw new Error("state");
    revision.current = p.revision; offset.current = p.now - Date.now(); setPushReady(p.pushReady); setEnabled(true); save(p.state); setConnection("connected");
  }, [save]);
  const request = useCallback(async (body?: unknown) => {
    const response = await fetch("/api/patates", { method: body ? "POST" : "GET", cache: "no-store", headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(room.current ? { Authorization: `Bearer ${room.current}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const data = await response.json();
    if (!response.ok) { const error = new Error(String(response.status)); Object.assign(error, { data }); throw error; }
    return data;
  }, []);
  const act = useCallback(async (action: Action): Promise<FocusState | null> => {
    if (sending.current) return null;
    sending.current = true; setBusy(true);
    try {
      if (room.current) {
        const gen = generation.current;
        // Timestamps travel in server time while paired.
        if (action.type === "break" && action.at) action = { ...action, at: action.at + offset.current };
        try { const p = await request({ op: "action", action, revision: revision.current }); if (gen === generation.current) { accept(p); return p.state as FocusState; } }
        catch (error) {
          if (gen !== generation.current) return null;
          if (error instanceof Error && error.message === "409") { const p = await request(); accept(p); setMessage(t("Diğer cihazdaki değişikliği aldım. İşlemini tekrar seç.", "Updated from your other device. Please try the action again.")); }
          else { setConnection("offline"); setMessage(t("Bağlantı kurulamadı. Tekrar dene veya eşleşmeyi keserek bu cihazda devam et.", "Connection failed. Retry or disconnect to continue on this device.")); }
        }
      } else {
        let next: FocusState | null = null;
        const update = async () => { next = transition(storageAvailable.current ? localState() : ref.current, action, Date.now()); save(next); };
        if (navigator.locks) await navigator.locks.request(KEY, update); else await update();
        return next;
      }
      return null;
    } finally { sending.current = false; setBusy(false); }
  }, [request, accept, save, t]);
  const bump = useCallback((name: string, ms = 650) => { setMove(name); clearTimeout(moveTimer.current); moveTimer.current = setTimeout(() => setMove(""), ms); }, []);
  /** Run an action, then let the potato react to what actually changed. */
  const go = useCallback(async (action: Action) => {
    const prev = ref.current; setMessage(""); setAsk(false);
    const next = await act(action);
    if (!next || (next.phase === prev.phase && next.start === prev.start)) return next;
    bump("hop");
    const time = new Date(), hour = time.getHours(), weekday = time.getDay(), today = day(time.getTime());
    if (next.phase === "focus" && prev.phase === "idle") {
      const egg = hour < 5 ? "night" : weekday === 5 && hour >= 14 ? "friday" : weekday === 1 && hour < 11 ? "monday" : "";
      if (egg && firstTime("patates-eggs", egg, today)) setMessage(egg === "night" ? t("Bu saatte mi? Peki, ama molaları atlamak yok.", "At this hour? Fine, but no skipping breaks.") : egg === "friday" ? t("Cuma öğleden sonrası. Son düzlük, hadi.", "Friday afternoon. Home stretch, let's go.") : t("Pazartesi sabahı. Yavaş yavaş ısınalım.", "Monday morning. Let's ease into it."));
      else if (next.stats.sessions === 0 && hour < 12) setMessage(t("Günaydın. Günün ilk oturumu, taptaze.", "Good morning. First session of the day."));
      else if (hour >= 19) setMessage(t("Akşam mesaisi. Kısa tutalım, olur mu?", "Evening shift. Let's keep it short."));
    } else if (next.phase === "break") {
      const counted = next.round > prev.round, long = next.end - next.start > next.settings.rest * minute(next) + 1;
      const milestone = !counted ? "" : next.total === 10 && firstTime("patates-milestones", "s10") ? t("10 oturum oldu. Çuval dolmaya başladı!", "Ten sessions. The sack is filling up!")
        : next.total === 50 && firstTime("patates-milestones", "s50") ? t("50 oturum! Artık sıkı bir ekibiz.", "Fifty sessions! We make a solid team.")
        : next.total === 100 && firstTime("patates-milestones", "s100") ? t("100 oturum. Bu patates seninle gurur duyuyor.", "One hundred sessions. This potato is proud of you.")
        : next.streak >= 7 && firstTime("patates-milestones", "streak7") ? t("7 gündür her gün kalkıyorsun. Filiz verecek vakit bulamadım!", "Seven days in a row. I haven't had time to sprout!") : "";
      if (milestone) setMessage(milestone);
      else if (next.autoBreak) setMessage(t("Uzaklaştığını fark ettim, molanı başlattım.", "I noticed you stepped away, so I started your break."));
      else if (!counted) setMessage(t("Erken kalktık. Bu oturum sayılmadı ama yürümek yine iyi gelir.", "We got up early. This one doesn't count as a session, but the walk still helps."));
      else if (long) setMessage(t(`${next.settings.longRest} dakikalık uzun mola. Bunu hak ettik.`, `A long ${next.settings.longRest}-minute break. We earned it.`));
    } else if (next.phase === "focus" && prev.phase === "break") {
      const left = Math.max(1, Math.ceil(next.settings.goal - next.progress - 1e-6));
      setMessage(left === 1 ? t("Son oturum. Tarla göründü!", "Last session. I can see the field!") : t(`Geri döndük. ${left} oturum kaldı.`, `We're back. ${left} sessions to go.`));
    } else if (next.phase === "done" && firstTime("patates-milestones", "home")) setMessage(t("İlk kez tarlaya vardık. Bunu unutmam!", "Our first trip home. I won't forget this!"));
    return next;
  }, [act, bump, t]);
  const goRef = useRef(go);
  useEffect(() => { goRef.current = go; }, [go]);
  // Hydrate browser-only storage after the server-rendered first frame.
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect */
    save(localState()); setReady(true);
    setPipSupported("documentPictureInPicture" in window);
    setPerm("Notification" in window ? Notification.permission : "unsupported");
    try { setPush(localStorage.getItem("patates-push") === "on"); } catch {}
    let token = "";
    try { token = localStorage.getItem(ROOM) || ""; } catch {}
    const incoming = new URLSearchParams(location.hash.slice(1)).get("pair");
    if (incoming && /^[a-f0-9]{48}$/.test(incoming)) { token = incoming; history.replaceState(null, "", location.pathname + location.search); try { localStorage.setItem(INTRO, "1"); } catch {} }
    // The page opens on the rhythm screen whenever no session is under way; the timer comes after it.
    try { const saved = localState(); if (saved.phase === "idle" && !saved.round && !saved.progress) setSetup(!localStorage.getItem(INTRO) && !token && saved.total === 0 ? "first" : "open"); } catch {}
    if (/^[a-f0-9]{48}$/.test(token)) { room.current = token; localStorage.setItem(ROOM, token); setPaired(true); setConnection("connecting"); }
    request().then((p) => { if (p.state) accept(p); else { setEnabled(p.enabled); setPushReady(p.pushReady); } }).catch(() => setConnection("offline"));
    // Tick just after each displayed second turns over, so every second on the clock lasts one second.
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const time = Date.now() + offset.current, second = minute(ref.current) / 60;
      setNow(time);
      timer = setTimeout(tick, Math.min(500, Math.max(50, (((ref.current.end - time) % second) + second) % second + 15)));
    };
    tick();
    const storage = (event: StorageEvent) => { if (event.key === KEY && !room.current) save(localState()); if (event.key === ROOM) location.reload(); };
    addEventListener("storage", storage);
    return () => { clearTimeout(timer); removeEventListener("storage", storage); };
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [save, request, accept]);
  useEffect(() => {
    if (!paired) return;
    const poll = async () => {
      if (sending.current) return;
      const gen = generation.current;
      try { const p = await request(); if (gen !== generation.current) return; if (p.revision > revision.current || !revision.current) accept(p); else setConnection("connected"); }
      catch { if (gen === generation.current) setConnection("offline"); }
    };
    // Live updates arrive over one streamed response; polling stays as a slow safety net.
    const abort = new AbortController();
    let attempt = 0, retry: ReturnType<typeof setTimeout> | undefined;
    const listen = async () => {
      const gen = generation.current;
      try {
        const response = await fetch("/api/patates?stream=1", { cache: "no-store", headers: { Authorization: `Bearer ${room.current}` }, signal: abort.signal });
        if (!response.ok || !response.body) throw new Error(String(response.status));
        attempt = 0;
        const reader = response.body.getReader(), decoder = new TextDecoder();
        let buffer = "";
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          for (let cut = buffer.indexOf("\n\n"); cut >= 0; cut = buffer.indexOf("\n\n")) {
            const line = buffer.slice(0, cut); buffer = buffer.slice(cut + 2);
            if (!line.startsWith("data: ") || gen !== generation.current || sending.current) continue;
            try { const p = JSON.parse(line.slice(6)) as Packet; if (p.revision > revision.current || !revision.current) accept(p); else setConnection("connected"); } catch {}
          }
        }
      } catch { if (abort.signal.aborted) return; if (gen === generation.current) setConnection("offline"); }
      if (!abort.signal.aborted) retry = setTimeout(listen, Math.min(30000, 1000 * 2 ** attempt++));
    };
    void listen();
    const timer = setInterval(poll, 30000); addEventListener("focus", poll);
    return () => { abort.abort(); clearTimeout(retry); clearInterval(timer); removeEventListener("focus", poll); };
  }, [paired, request, accept]);
  useEffect(() => {
    if (!ready || !now || (state.phase !== "focus" && state.phase !== "break")) return;
    const stage = state.phase === "focus" ? reminderOffsets.filter((m) => now >= state.end + m * minute(state)).length - 1 : breakStage(state.end, now, minute(state));
    if (stage < 0) return;
    const event = `${state.phase}:${state.end}:${stage}`;
    if (handled.current !== event) {
      handled.current = event;
      const early = state.phase === "focus" && stage === 0, finishing = state.phase === "break" && (state.settings.auto || journey(state, now) >= state.settings.goal - 1e-6);
      // Uses the site's sounds and its on/off switch in the top bar. Only the heads-up stays soft.
      ringOnce(event, early ? chime : alarm);
      if (!early && matchMedia("(pointer: coarse)").matches && document.visibilityState === "visible") { try { navigator.vibrate?.([70, 50, 70]); } catch {} }
      // These react to the clock reaching a deadline, not to a render.
      /* eslint-disable react-hooks/set-state-in-effect */
      if (!early) bump("hop");
      if (state.phase === "break" && !finishing) {
        setMessage(t("Mola bitti. Hazır olduğunda devam edelim.", "Break's over. Continue when you're ready."));
        // Ask for notifications in context, once, after the first finished break.
        try { if (!localStorage.getItem("patates-asked") && "Notification" in window && Notification.permission === "default" && state.quietUntil <= now) { localStorage.setItem("patates-asked", "1"); setAsk(true); } } catch {}
      }
      /* eslint-enable react-hooks/set-state-in-effect */
      // A visible tab in a window nobody is looking at misses the sound just the same.
      if (!early && state.quietUntil <= now && !push && "Notification" in window && Notification.permission === "granted" && (document.visibilityState !== "visible" || !document.hasFocus())) {
        const body = state.phase === "break" ? t("Mola bitti, oturum sırada.", "Break's over, next session is up.") : now >= state.end + 5 * minute(state) ? t("Oturum uzadı, mola sırada.", "The session ran long. Time for a break.") : t("Oturum bitti, mola sırada.", "Session's done. Time for a break.");
        // Stays on screen until answered; a repeat replaces the previous one and alerts again.
        const options = { body, tag: "patates-local", icon: "/patates-cuvali/icon-192.png", requireInteraction: true, renotify: true } as NotificationOptions;
        navigator.serviceWorker?.getRegistration("/patates-cuvali/").then((reg) => { if (reg) return reg.showNotification("Pato", options); const shown = new Notification("Pato", options); shown.onclick = () => { window.focus(); shown.close(); }; }).catch(() => {});
      }
    }
    // A finished break waits for the user unless auto continue is on or the journey is complete.
    if (state.phase === "break" && now >= state.end && !busy && (!paired || connection !== "offline") && (state.settings.auto || journey(state, now) >= state.settings.goal - 1e-6)) void goRef.current({ type: "resume" });
  }, [now, state, ready, busy, connection, paired, bump, push, t]);
  useEffect(() => {
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setAsk(false); setPop(""); }
      if (event.code === "Space" && !event.repeat && !(event.target as HTMLElement)?.closest("button,input,select,textarea,a")) {
        event.preventDefault();
        // On the setup screen Space presses its button; otherwise it drives the timer.
        const done = stageRef.current?.querySelector<HTMLButtonElement>("[data-setup-done]");
        if (done) done.click();
        else void goRef.current({ type: ref.current.phase === "focus" ? "break" : ref.current.phase === "idle" ? "start" : ref.current.phase === "done" ? "reset" : "resume" });
      }
    };
    addEventListener("keydown", keyboard); pip?.document.addEventListener("keydown", keyboard);
    return () => { removeEventListener("keydown", keyboard); pip?.document.removeEventListener("keydown", keyboard); };
  }, [pip]);
  useEffect(() => () => { clearTimeout(moveTimer.current); }, []);
  useEffect(() => {
    const retry = async () => {
      let pending: { token: string; device: string }[];
      try { pending = JSON.parse(localStorage.getItem(PENDING) || "[]"); if (!Array.isArray(pending)) return; } catch { return; }
      for (const item of pending) {
        if (!item || typeof item.token !== "string" || typeof item.device !== "string" || !/^[a-f0-9]{48}$/.test(item.token) || !/^[a-f0-9-]{20,40}$/.test(item.device)) continue;
        try {
          const response = await fetch("/api/patates", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${item.token}` }, body: JSON.stringify({ op: "unsubscribe", device: item.device }) });
          if (!response.ok && response.status !== 404) continue;
          const current = JSON.parse(localStorage.getItem(PENDING) || "[]") as typeof pending;
          localStorage.setItem(PENDING, JSON.stringify(current.filter((entry) => entry.token !== item.token || entry.device !== item.device)));
        } catch {}
      }
    };
    void retry(); addEventListener("online", retry);
    const timer = setInterval(retry, 30000);
    return () => { removeEventListener("online", retry); clearInterval(timer); };
  }, []);
  useEffect(() => {
    if (!pip || !theme) return;
    pip.document.documentElement.setAttribute("data-theme", theme);
  }, [pip, theme]);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(""), 10000);
    return () => clearTimeout(timer);
  }, [message]);
  useEffect(() => {
    if (!ready || state.phase === "idle" || state.phase === "done" || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | undefined, disposed = false;
    const acquire = async () => { if (document.visibilityState !== "visible") return; try { const value = await navigator.wakeLock.request("screen"); if (disposed) await value.release(); else lock = value; } catch {} };
    void acquire(); document.addEventListener("visibilitychange", acquire);
    return () => { disposed = true; void lock?.release(); document.removeEventListener("visibilitychange", acquire); };
  }, [ready, state.phase]);
  async function ensureRoom() {
    if (room.current) return request() as Promise<Packet>;
    const packet = await request({ op: "create", state: ref.current, now: Date.now() });
    room.current = packet.token; localStorage.setItem(ROOM, packet.token); generation.current++; setPaired(true); accept(packet);
    return packet as Packet;
  }
  async function pair() {
    setBusy(true);
    try { await ensureRoom(); const url = `${location.origin}${english ? "/en" : ""}/pato#pair=${room.current}`; setPairUrl(url); setQr(await QRCode.toDataURL(url, { width: 220, margin: 2, color: { dark: "#263f30", light: "#ffffff" } })); }
    catch { say(t("Telefon bağlantısı henüz hazır değil. Bu cihazda kullanmaya devam edebilirsin.", "Phone pairing isn't available yet. You can keep using this device.")); }
    finally { setBusy(false); }
  }
  async function registration() {
    const reg = await navigator.serviceWorker.register("/patates-cuvali/sw.js", { scope: "/patates-cuvali/" });
    const worker = reg.installing || reg.waiting;
    if (!reg.active && worker) await new Promise<void>((resolve, reject) => {
      worker.addEventListener("statechange", () => { if (worker.state === "activated") resolve(); if (worker.state === "redundant") reject(new Error("worker")); });
    });
    return reg;
  }
  async function notifications() {
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    if (ios && !matchMedia("(display-mode: standalone)").matches) { say(t("iPhone: Paylaş → Ana Ekrana Ekle. Ardından simgeden açıp bildirimleri etkinleştir.", "iPhone: Share → Add to Home Screen. Open from that icon, then enable notifications.")); return; }
    if (!("Notification" in window)) { say(t("Bu tarayıcı bildirim desteklemiyor. Sayfa açıkken sesli hatırlatmayı kullanabilirsin.", "This browser doesn't support notifications. Use sound while the page is open.")); return; }
    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      setPerm(permission);
      if (permission !== "granted") { say(t("İzin verilmedi. Tarayıcının site ayarlarından bildirimleri açabilirsin.", "Permission wasn't granted. You can enable notifications in browser site settings.")); return; }
      // Without server push the page itself still raises a system notification while it is open.
      if (!pushReady || !("serviceWorker" in navigator) || !("PushManager" in window)) { say(t("Tamam. Bu sayfa açık kaldıkça süre dolunca ekranında bildirim göstereceğim.", "Done. While this page stays open I'll show a notification on your screen when time is up.")); return; }
      const packet = await ensureRoom();
      if (!packet.pushReady || !packet.publicKey) { say(t("Arka plan bildirimleri için sunucu yapılandırması gerekiyor. Henüz etkin değil.", "Background notifications require server configuration. They aren't enabled yet.")); return; }
      const reg = await registration();
      const key = Uint8Array.from(atob(packet.publicKey.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - packet.publicKey.length % 4) % 4)), (c) => c.charCodeAt(0));
      const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      let device = localStorage.getItem(DEVICE); if (!device) { device = crypto.randomUUID(); localStorage.setItem(DEVICE, device); }
      await request({ op: "subscribe", device, subscription: sub.toJSON() });
      setPush(true); localStorage.setItem("patates-push", "on"); say(t("Bildirim aboneliği kaydedildi. Süre sonunda sunucu haber verecek.", "Notifications are subscribed. The server will send your timer reminder."));
      await reg.showNotification("Pato", { body: t("Bu cihazın bildirimleri hazır.", "Notifications on this device are ready."), tag: "patates-test" });
    } catch { say(t("Bildirim açılamadı. Bağlantını ve tarayıcı izinlerini kontrol edip tekrar dene.", "Couldn't enable notifications. Check your connection and browser permissions.")); }
    finally { setBusy(false); }
  }
  async function disconnect() {
    setBusy(true);
    try {
      const device = localStorage.getItem(DEVICE);
      const result = await settleDisconnect(
        async () => { if (device && room.current) await request({ op: "unsubscribe", device }); },
        async () => { const reg = await navigator.serviceWorker?.getRegistration("/patates-cuvali/"); await (await reg?.pushManager.getSubscription())?.unsubscribe(); },
      );
      if (result.remotePending && device) {
        let pending: { token: string; device: string }[] = [];
        try { pending = JSON.parse(localStorage.getItem(PENDING) || "[]"); if (!Array.isArray(pending)) pending = []; } catch {}
        localStorage.setItem(PENDING, JSON.stringify([...pending, { token: room.current, device }]));
      }
      // Keep remaining time when returning from the server clock to this device clock.
      const s = { ...ref.current, start: Math.max(0, ref.current.start - offset.current), end: Math.max(0, ref.current.end - offset.current), quietUntil: Math.max(0, ref.current.quietUntil - offset.current) };
      generation.current++; room.current = ""; revision.current = 0; offset.current = 0; localStorage.removeItem(ROOM); localStorage.removeItem("patates-push"); save(s); setPaired(false); setPush(false); setPairUrl(""); setQr(""); setConnection("local");
      void request().then((p) => { setEnabled(p.enabled); setPushReady(p.pushReady); }).catch(() => {});
      if (result.remotePending || result.localPending) say(t("Bu cihazda devam edebilirsin. Eski bildirimler henüz tamamen kapatılamadı; sunucu iptali bağlantı gelince tekrar denenecek. Gerekirse tarayıcı site ayarlarından bildirimleri kapat.", "You can continue locally. Old reminders couldn't be fully disabled; server cancellation will retry when connected. You can also disable notifications in browser site settings."));
    } catch { say(t("Yerel depolama kullanılamadı. Tarayıcı site ayarlarından bildirimleri kapatıp sayfayı yeniden aç.", "Local storage is unavailable. Disable notifications in browser site settings and reopen this page.")); }
    finally { setBusy(false); }
  }
  async function compact() {
    try {
      const api = (window as Window & { documentPictureInPicture?: PipAPI }).documentPictureInPicture;
      if (!api) return;
      if (pip) { pip.focus(); return; }
      const win = await api.requestWindow({ width: 360, height: 540 });
      document.querySelectorAll('link[rel="stylesheet"],style').forEach((node) => win.document.head.appendChild(node.cloneNode(true)));
      win.document.title = "Pato";
      win.document.documentElement.dataset.theme = document.documentElement.dataset.theme;
      win.document.documentElement.className = document.documentElement.className;
      win.document.body.style.margin = "0";
      win.document.body.style.background = "var(--color-void)";
      setPip(win);
      win.addEventListener("pagehide", () => setPip(null), { once: true });
    } catch { say(t("Köşe penceresi açılamadı. Bu sekmede devam edebilirsin.", "The compact window couldn't open. Keep using this tab.")); }
  }
  async function share() {
    const canvas = document.createElement("canvas"); canvas.width = 1080; canvas.height = 1350;
    const ctx = canvas.getContext("2d"); if (!ctx) return;
    ctx.fillStyle = "#eef2e8"; ctx.fillRect(0, 0, 1080, 1350); ctx.fillStyle = "#263f30"; ctx.textAlign = "center";
    ctx.font = "bold 74px sans-serif"; ctx.fillText("Pato", 540, 180);
    ctx.font = "40px sans-serif"; ctx.fillText(t("Bugün tarlaya vardık.", "We made it to the field."), 540, 260);
    const image = new window.Image(); image.src = "/patates-cuvali/character.png";
    await image.decode(); ctx.drawImage(image, image.width / 2, image.height / 2, image.width / 2, image.height / 2, 190, 320, 700, 520);
    ctx.font = "bold 48px sans-serif"; ctx.fillText(`${state.round} ${t("oturum", "sessions")} · ${Math.round(state.sessionFocus)} ${t("dk odak", "min focus")}`, 540, 960);
    ctx.font = "36px sans-serif"; ctx.fillText(`${Math.round(state.sessionWalk)} ${t("dk yürüyüş", "min walking")} · ${state.streak} ${t("gün seri", "day streak")}`, 540, 1040);
    ctx.font = "30px sans-serif"; ctx.fillText("sametbrr.com/pato", 540, 1240);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve)); if (!blob) return;
    const file = new File([blob], "pato.png", { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); } catch {} }
    else { const url = URL.createObjectURL(file), a = document.createElement("a"); a.href = url; a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
  }
  function tap() {
    const time = Date.now(); lastTap.current = [...lastTap.current.filter((x) => time - x < 2200), time];
    if (lastTap.current.length >= 5) { lastTap.current = []; bump("flip", 1150); say(t("Tamam tamam, püre olacağım!", "Easy there, I'll turn into mash!")); return; }
    bump("wiggle");
    if (lastTap.current.length === 1) say(t("Çuval gibi oturmayalım, olur mu?", "Let's not sit here like a sack of potatoes."));
  }
  const unit = minute(state), locale = english ? "en-GB" : "tr-TR";
  // Never show more than the block itself: a fresh start or a 5 minute snooze must open on its own length.
  const cap = state.phase === "focus" && state.postponed ? 5 * unit : state.end - state.start;
  const remaining = Math.min(Math.max(0, cap), Math.max(0, state.end - now)), overdue = state.phase === "focus" && now >= state.end;
  const elapsed = overdue ? Math.max(0, now - state.end) : 0;
  // Time left rounds up (05:00 down to 00:01); time over counts up from +00:00.
  const seconds = Math.max(0, overdue ? Math.floor(elapsed / unit * 60 + 1e-6) : Math.ceil((state.phase === "idle" ? state.settings.focus * unit : remaining) / unit * 60 - 1e-6));
  const clock = `${overdue ? "+" : ""}${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  const ticking = ready && (state.phase === "focus" || state.phase === "break");
  useEffect(() => {
    if (!ticking) return;
    const original = document.title;
    return () => { document.title = original; };
  }, [ticking]);
  // While Pato waits for an answer the tab title alternates with a call to act.
  const breakOver = state.phase === "break" && now >= state.end, waiting = ready && (overdue || breakOver);
  const call = waiting && Math.floor(now / 1000) % 2 === 0 ? overdue ? t("Mola zamanı", "Break time") : t("Mola bitti", "Break's over") : "";
  useEffect(() => { if (ticking) document.title = call ? `● ${call} · Pato` : `${clock} · Pato`; }, [ticking, clock, call]);
  // A popover closes when the pointer goes down anywhere outside the icon bar, in either window.
  useEffect(() => {
    if (!pop) return;
    const away = (event: Event) => { if (!(event.target as HTMLElement | null)?.closest?.("[data-bar]")) setPop(""); };
    document.addEventListener("pointerdown", away); pip?.document.addEventListener("pointerdown", away);
    return () => { document.removeEventListener("pointerdown", away); pip?.document.removeEventListener("pointerdown", away); };
  }, [pop, pip]);
  const restFraction = state.phase === "break" ? Math.min(1, Math.max(0, (now - state.start) / (state.end - state.start))) : 0;
  const late = elapsed / unit;
  const locked = (state.phase !== "idle" || state.round > 0 || state.progress > 0) && state.phase !== "done";
  // The setup screen only exists while the rhythm can still change.
  const mode = locked ? "" : setup;
  const { goal, focus, rest } = state.settings;
  const pose = mode ? "sit" : state.phase === "done" ? "home" : state.phase === "break" ? breakOver ? "sit" : state.seated ? "stretch" : "walk" : late > 5 ? "sprout" : "sit";
  // The potato dries out gradually while it waits, before the rooted and stone looks take over.
  const drying = overdue && late < 35 ? { filter: `saturate(${(1 - .45 * late / 35).toFixed(3)})` } : undefined;
  // Three games per break, moving through the list as the sessions go by.
  const picks = Array.from({ length: Math.min(3, games.length) }, (_, i) => games[(state.round + i) % games.length]);
  const movement = (state.seated ? [t("Omuzlarını yavaşça çevir. Üç derin nefes.", "Gently roll your shoulders. Take three deep breaths."), t("Parmaklarını açıp kapat, bileklerini yavaşça çevir.", "Open and close your hands, then gently turn your wrists."), t("Bakışını ekrandan uzaklaştır. Rahat bir nefes al.", "Look away from the screen. Take a comfortable breath.")] : [t("Bir bardak su al. Birkaç adım da benim için.", "Get a glass of water. Take a few steps for me."), t("Pencereye kadar yürü. Biraz uzağa bak.", "Walk over to a window and look into the distance."), t("Koridorun sonuna kadar gidip gelelim mi?", "How about a walk to the end of the hall and back?")])[Math.min(2, Math.floor(restFraction * 3))];
  const speech = message || (state.phase === "done" ? t("Tarlaya vardık. Sen de iyi geldin!", "Home at last. Thanks for the company!") : state.phase === "break" ? t("Mola bitti. Hazır olduğunda devam edelim.", "Break's over. Continue when you're ready.") : elapsed >= 35 * unit ? t("Filizlendim. Beni bu sandalyeden kurtar!", "I've sprouted. Rescue me from this chair!") : overdue ? t("Süre doldu. Kök salmadan kalkalım mı?", "Time's up. Shall we move before I grow roots?") : state.phase === "focus" ? t("Sen işine bak. Ben buradayım.", "Focus on your work. I'm right here.") : t("Bir iş seç. Gerisini birlikte hallederiz.", "Pick one task. We'll take it from here."));
  const bubble = mode === "first" ? t("Merhaba, ben Pato. Ritmini seç, kaç oturum çalışacağımızı söyle.", "Hi, I'm Pato. Pick a rhythm and tell me how many sessions we'll do.")
    : mode === "open" ? t("Bugün hangi ritimde çalışalım?", "Which rhythm shall we work in today?")
    : mode === "edit" ? t("Ritmi değiştirelim mi? Plan da ona göre güncellenir.", "Changing the rhythm? The plan follows along.")
    : state.phase === "break" && !breakOver && !message ? movement : speech;
  const chip = mode === "first" ? t("İlk kurulum", "First setup") : mode === "open" ? t("Ritim", "Rhythm") : mode === "edit" ? t("Ritmi düzenle", "Edit rhythm")
    : state.phase === "done" ? t("Tarladayız", "Home in the field")
    : state.phase === "break" ? breakOver ? t("Mola bitti", "Break finished") : state.end - state.start > rest * unit + 1 ? t("Uzun mola", "Long break") : state.seated ? t("Mola · masada esneme", "Break · desk stretches") : t("Mola · biraz hareket", "Break · a little movement")
    : state.phase === "focus" ? overdue ? t("Süre doldu", "Time's up") : `${t("Odak", "Focus")} ${Math.min(goal, state.round + 1)}/${goal}` : t("Hazır", "Ready");
  const tone = mode ? "paper" : state.phase === "focus" ? "night" : state.phase === "break" ? "meadow" : "paper";

  // The day as a route; the same rows feed the side list and the "next" line under the button.
  const rows = dayPlan(state, now), field = rows[rows.length - 1], upcoming = rows.find((row) => row.status === "next");
  const time = (at: number | null) => at === null || !ready ? "" : new Date(at).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
  const block = focus * unit;
  const fill = state.phase === "focus" ? Math.min(1, Math.max(0, (now - state.start) / block)) : state.phase === "break" ? breakOver ? 1 : restFraction : 0;
  const toCount = state.phase === "focus" ? Math.ceil((block * COUNTED - (now - state.start)) / unit) : 0;
  const note = state.phase === "idle" ? t("Cetvel bu oturumun dakikalarını gösterir. Kesik çizgiyi geçince oturum sayılır.", "The ruler shows this session's minutes. Past the dashed line, the session counts.")
    : overdue ? t("Mola kendiliğinden başlamaz. Sen kalkınca başlar.", "The break doesn't start by itself. It starts when you get up.")
    : state.phase === "focus" ? toCount > 0 ? t(`Sayılmasına ${toCount} dk var. Şimdi kalkarsan bu oturum sayılmaz.`, `${toCount} min until it counts. Get up now and this session won't count.`) : t("Bu oturum sayıldı. İstediğin an kalkabilirsin.", "This session counts. Get up whenever you like.")
    : breakOver ? t("Yeni oturum, sen devam edince başlar.", "The next session starts when you continue.") : t("Erken dönersen yol o kadar ilerler.", "Come back early and the journey advances that much.");
  const { longRest, longEvery } = state.settings;
  const rhythmText = `${goal} ${t("oturum", "sessions")} · ${focus} ${t("dk odak", "min focus")} · ${rest} ${t("dk mola", "min break")}${goal >= longEvery ? ` · ${t(`her ${longEvery} oturumda ${longRest} dk uzun mola`, `a ${longRest} min long break every ${longEvery} sessions`)}` : ""}`;
  const nextText = state.phase === "idle" || !upcoming ? "" : upcoming.kind === "field" ? t("Tarla", "The field")
    : upcoming.kind === "break" ? `${Math.round(upcoming.minutes)} ${t("dk mola", "min break")}${overdue ? "" : ` · ${time(upcoming.at)}`}` : `${t("Odak", "Focus")} ${upcoming.n}/${goal} · ${focus} ${t("dk", "min")}`;

  // Rhythm controls live in one place: the setup screen inside the card.
  const apply = (patch: Partial<Settings>) => { void act({ type: "settings", settings: { ...ref.current.settings, ...patch } }); };
  const rhythm = custom ? null : rhythmOf(state.settings);
  const limits = { goal: [1, 12, 1], focus: [5, 90, 5], rest: [1, 20, 1], longRest: [5, 30, 5], longEvery: [2, 8, 1] } as const;
  const labels = { goal: t("Oturum", "Sessions"), focus: t("Odak", "Focus"), rest: t("Mola", "Break"), longRest: t("Uzun mola", "Long break"), longEvery: t("Uzun mola sırası", "Long break after") };
  const names = { klasik: t("Klasik", "Classic"), derin: t("Derin", "Deep") };
  const stepper = (key: keyof typeof limits, off: boolean) => {
    const [min, max, by] = limits[key], value = state.settings[key];
    return <span className={styles.step}>
      <button aria-label={`${labels[key]} ${t("azalt", "decrease")}`} disabled={off || value <= min} onClick={() => apply({ [key]: Math.max(min, value - by) })}>−</button>
      <output>{value}{key === "goal" ? "" : key === "longEvery" ? t(". oturum", " sessions") : t(" dk", " min")}</output>
      <button aria-label={`${labels[key]} ${t("artır", "increase")}`} disabled={off || value >= max} onClick={() => apply({ [key]: Math.min(max, value + by) })}>+</button>
    </span>;
  };
  const presets = (off: boolean) => <>
    {(Object.keys(rhythms) as RhythmKey[]).map((key) => <button key={key} className={styles.opt} aria-pressed={rhythm === key} disabled={off} onClick={() => { setCustom(false); apply(rhythms[key]); }}>
      {names[key]}<small>{rhythms[key].focus} {t("dk odak", "min focus")}<br />{rhythms[key].rest} {t("dk mola", "min break")}</small>
    </button>)}
    <button className={styles.opt} aria-pressed={!rhythm} disabled={off} onClick={() => setCustom(true)}>
      {t("Özel", "Custom")}<small>{!rhythm ? <>{focus} {t("dk odak", "min focus")}<br />{rest} {t("dk mola", "min break")}</> : <>{t("Süreleri", "Set your")}<br />{t("sen seç", "own times")}</>}</small>
    </button>
  </>;
  // Custom times sit two by two so the card keeps its height.
  const customRows = (off: boolean) => <div className={styles.grid2}>{(["focus", "rest", "longRest", "longEvery"] as const).map((key) => <div className={styles.cell} key={key}><span>{labels[key]}</span>{stepper(key, off)}</div>)}</div>;
  // Leaving the rhythm screen leads to the timer; starting it is a separate, deliberate press.
  const finishSetup = () => { setSetup(""); try { localStorage.setItem(INTRO, "1"); } catch {} };

  // Icon bar: the three ways Pato can reach you, plus reset and the compact window.
  const screenOn = perm === "granted";
  const linkState = connection === "connected" ? t("Cihazlar eşleşti", "Devices connected") : connection === "offline" ? t("Bağlantı bekleniyor", "Waiting for connection") : connection === "connecting" ? t("Bağlanıyor…", "Connecting…") : t("Yalnızca bu cihaz", "This device only");
  const popover = pop === "sound" ? <>
    <h3>{t("Sesli alarm", "Sound alarm")}<span className={soundOn ? styles.on : ""}>{soundOn ? t("Açık", "On") : t("Kapalı", "Off")}</span></h3>
    <p>{t("Süre dolunca çalar, cevap verene kadar tekrarlar. Sitenin üst çubuğundaki ses düğmesiyle aynı ayardır.", "Rings when time is up and repeats until you answer. It is the same setting as the sound switch in the site's top bar.")}</p>
    <button className={`${styles.mini} ${soundOn ? "" : styles.go}`} onClick={() => setSoundOn(!soundOn)}>{soundOn ? t("Sesi kapat", "Turn sound off") : t("Sesi aç", "Turn sound on")}</button>
  </> : pop === "screen" ? <>
    <h3>{t("Ekran bildirimi", "Screen notification")}<span className={screenOn ? styles.on : ""}>{screenOn ? t("Açık", "On") : perm === "denied" ? t("Engelli", "Blocked") : t("Kapalı", "Off")}</span></h3>
    <p>{t("Başka pencerede çalışırken de ekranında görünür. Sesi kaçırırsan bu yakalar.", "Shows on your screen even while you work in another window. If you miss the sound, this catches you.")}</p>
    {screenOn ? <p>{t("Kapatmak için tarayıcının site ayarlarını kullan.", "To turn it off, use the browser's site settings.")}</p>
      : perm === "denied" ? <p>{t("Tarayıcı bu site için bildirimi engellemiş. Site ayarlarından izin verebilirsin.", "The browser blocks notifications for this site. You can allow them in site settings.")}</p>
      : perm === "unsupported" ? <p>{t("Bu tarayıcıda yok. iPhone'da: Paylaş → Ana Ekrana Ekle, sonra simgeden aç.", "Not available in this browser. On iPhone: Share → Add to Home Screen, then open the icon.")}</p>
      : <button className={`${styles.mini} ${styles.go}`} onClick={() => { Notification.requestPermission().then(setPerm).catch(() => {}); }}>{t("İzin ver", "Allow")}</button>}
  </> : pop === "phone" ? <>
    <h3>{t("Telefon", "Phone")}<span className={paired ? styles.on : ""}>{linkState}</span></h3>
    <p>{paired ? t("Seans eşleşmiş cihazlarda birlikte ilerler.", "The session moves together on paired devices.") : t("Seans şu an bu cihazda saklanıyor. Telefonunla eşleştirirsen masadan uzaktayken de bildirim alırsın.", "The session is saved on this device. Pair your phone to get reminders away from your desk.")}</p>
    {pairUrl && <div className={styles.pair}>
      {qr && <Image src={qr} width={220} height={220} unoptimized alt={t("Telefon eşleştirme QR kodu", "Phone pairing QR code")} />}
      <p>{t("Bu kodu yalnızca kendi cihazında aç. Bağlantı, seansını yönetme yetkisi verir.", "Open this only on your own device. The link grants control of this session.")}</p>
      <button className={styles.mini} onClick={() => navigator.clipboard.writeText(pairUrl).then(() => say(t("Eşleştirme bağlantısı kopyalandı.", "Pairing link copied."))).catch(() => say(t("Kopyalanamadı. QR kodu kullan.", "Couldn't copy. Use the QR code.")))}>{t("Bağlantıyı kopyala", "Copy link")}</button>
    </div>}
    <p>{pushReady ? t("iPhone'da Paylaş → Ana Ekrana Ekle, sonra simgeden aç. Bildirim ekran kapalıyken de gelir; teslim zamanı bağlantına ve cihaz ayarlarına bağlıdır.", "On iPhone: Share → Add to Home Screen, then open the icon. Reminders arrive with the screen locked; delivery depends on connectivity and device settings.") : t("Telefon bildirimleri bu kurulumda henüz açık değil.", "Phone notifications aren't enabled on this setup yet.")}</p>
    <div className={styles.row}>
      <button className={`${styles.mini} ${paired ? "" : styles.go}`} onClick={pair} disabled={busy || (!enabled && !paired)}>{t("Telefonla eşleştir", "Pair your phone")}</button>
      {pushReady && <button className={styles.mini} onClick={notifications} disabled={busy || !ready}>{push ? t("Bildirim aboneliğini yenile", "Refresh notifications") : t("Bu cihazda bildirimleri aç", "Enable notifications here")}</button>}
      {paired && <button className={`${styles.mini} ${styles.warn}`} disabled={busy} onClick={disconnect}>{t("Eşleşmeyi ve bildirimleri kapat", "Disconnect and stop reminders")}</button>}
    </div>
  </> : pop === "reset" ? <>
    <h3>{t("Seansı sıfırla", "Reset session")}</h3>
    <p>{t("Sayaç ve yol baştan başlar. Bugünkü toplamların korunur.", "The timer and the journey start over. Today's totals are kept.")}</p>
    <div className={styles.row}>
      <button className={`${styles.mini} ${styles.warn}`} disabled={busy || !ready} onClick={() => { setPop(""); setMessage(""); void act({ type: "reset" }); }}>{t("Evet, sıfırla", "Yes, reset")}</button>
      <button className={styles.mini} onClick={() => setPop("")}>{t("Vazgeç", "Cancel")}</button>
    </div>
  </> : null;
  const toggle = (name: typeof pop) => () => setPop(pop === name ? "" : name);
  const bar = <div className={styles.bar} data-bar>
    <button className={styles.ic} aria-label={t("Sesli alarm", "Sound alarm")} aria-pressed={soundOn} aria-expanded={pop === "sound"} onClick={toggle("sound")}><Icon name="sound" /></button>
    <button className={`${styles.ic} ${ready && !screenOn && !push ? styles.hint : ""}`} aria-label={t("Ekran bildirimi", "Screen notification")} aria-pressed={screenOn} aria-expanded={pop === "screen"} onClick={toggle("screen")}><Icon name="bell" /></button>
    {!pip && <button className={styles.ic} aria-label={t("Telefon", "Phone")} aria-pressed={paired} aria-expanded={pop === "phone"} onClick={toggle("phone")}><Icon name="phone" /></button>}
    {(locked || !mode || (!pip && pipSupported)) && <span className={styles.sep} aria-hidden />}
    {!locked && !mode && <button className={styles.ic} aria-label={t("Ritmi düzenle", "Edit rhythm")} disabled={busy || !ready} onClick={() => { setPop(""); setSetup("edit"); }}><Icon name="edit" /></button>}
    {locked && <button className={styles.ic} aria-label={t("Seansı sıfırla", "Reset session")} aria-expanded={pop === "reset"} onClick={toggle("reset")}><Icon name="reset" /></button>}
    {!pip && pipSupported && <button className={styles.ic} aria-label={t("Köşe penceresinde aç", "Open compact window")} onClick={compact}><Icon name="window" /></button>}
    {popover && <div className={styles.pop} role="dialog" aria-label={t("Ayar", "Setting")}>{popover}</div>}
  </div>;

  const main = () => { void go({ type: state.phase === "focus" ? "break" : state.phase === "break" ? "resume" : state.phase === "done" ? "reset" : "start" }); };
  const space = <kbd>{t("Boşluk", "Space")}</kbd>;
  const timerPanel = <div className={styles.panel}>
    <p id="pato-clock" className={`${styles.timer} ${overdue ? styles.overdue : ""}`} role="timer" aria-label={t("Kalan süre", "Time remaining")}>{ready ? clock : "25:00"}</p>
    <div className={styles.ribbon} aria-hidden>
      <span className={styles.ticks} /><span className={styles.fill} style={{ "--p": `${(fill * 100).toFixed(1)}%` } as CSSProperties} />
      {(state.phase === "idle" || (state.phase === "focus" && !overdue)) && <span className={styles.mark}><i>{t("sayılır", "counts")}</i></span>}
    </div>
    <p className={styles.note}>{note}</p>
    <div className={styles.cta}>
    <div className={styles.actions}>
      <button className={`${styles.primary} ${(state.phase === "focus" && !overdue) || (state.phase === "break" && !breakOver) ? styles.calm : ""}`} disabled={!ready || busy} onClick={main}>
        {state.phase === "focus" ? t("Kalk, biraz yürü", "Get up and walk") : state.phase === "break" ? breakOver ? t("Devam et", "Continue") : t("Molayı bitir, devam et", "End break and continue") : state.round || state.progress ? t("Devam et", "Continue") : t("Odaklanmaya başla", "Start focusing")} {space}
      </button>
      <div className={styles.more}>
      {state.phase === "focus" && <button className={styles.textButton} disabled={busy} onClick={() => { void go({ type: "break", seated: true }); }}><Icon name="desk" />{t("Masada esneyeceğim", "I'll stretch at my desk")}</button>}
      {state.phase === "break" && !breakOver && <button className={styles.textButton} disabled={busy} aria-pressed={state.seated} onClick={() => { setMessage(""); void act({ type: "seated" }); }}><Icon name={state.seated ? "walk" : "desk"} />{state.seated ? t("Kalkıp yürüyeceğim", "I'll get up and walk") : t("Bu molada masadayım", "I'm staying at my desk")}</button>}
      {overdue && !state.postponed && <button className={styles.textButton} disabled={busy} onClick={() => { void act({ type: "postpone" }).then((next) => { if (next?.postponed) setMessage(t("Beş dakika daha. Sonra kalkıyoruz, söz mü?", "Five more minutes. Then we get up, deal?")); }); }}><Icon name="snooze" />{t("5 dk ertele, bir kez", "Snooze 5 min, once")}</button>}
      {/* Take the break in the arcade: it starts seated and the arcade calls you back when it ends. */}
      {state.phase === "focus" && !pip && <button className={styles.textButton} disabled={busy} data-umami-event="pato-game" onClick={() => { void go({ type: "break", seated: true }).then((next) => { if (next?.phase === "break") router.push(english ? "/en/arcade" : "/arcade"); }); }}><Icon name="game" />{t("Molada bir oyun", "A game for the break")}</button>}
      </div>
    </div>
    {nextText && <p className={styles.next}><b>{t("Sonra", "Next")}</b><span>{nextText}</span></p>}
    </div>
    {state.phase === "break" && !breakOver && !pip && picks.length > 0 && <p className={styles.play}><span><Icon name="game" />{t("Molada kısa bir oyun? Süre bitince orada da haber veririm.", "A quick game on your break? I'll call you there when time is up.")}</span>{picks.map((game) => <Link key={game.href} href={game.href} data-umami-event="pato-game">{game.title}</Link>)}</p>}
    {ask && <div className={styles.ask} role="group" aria-label={t("Bildirim izni", "Notification permission")}>
      <p>{t("Bir dahaki molada haber vereyim mi? Sekme arkadayken de duyarsın.", "Want a heads-up at the next break? You'll get it even when this tab is in the background.")}</p>
      <div>
        <button onClick={() => { setAsk(false); if (pushReady && matchMedia("(pointer: coarse)").matches) { void notifications(); return; } Notification.requestPermission().then((result) => { setPerm(result); say(result === "granted" ? t("Tamam. Molada haber veririm.", "Done. I'll let you know at break time.") : t("İzin verilmedi. Sesle haber veririm.", "Permission wasn't granted. I'll use sound instead.")); }).catch(() => {}); }}>{t("Evet", "Yes")}</button>
        <button onClick={() => { setAsk(false); say(t("Peki. Zil simgesinden her zaman açabilirsin.", "Okay. You can enable it from the bell icon anytime.")); }}>{t("Şimdi değil", "Not now")}</button>
      </div>
    </div>}
  </div>;
  const donePanel = <div className={`${styles.panel} ${styles.arrive}`}>
    <h2>{t("Bugün tarlaya vardık.", "We made it to the field.")}</h2>
    <p>{Math.round(state.sessionFocus)} {t("dk odak", "min focus")} · {Math.round(state.sessionWalk)} {t("dk yürüyüş", "min walking")} · {state.streak} {t("gün seri", "day streak")}</p>
    <div className={styles.actions}>
      <button className={styles.primary} disabled={!ready || busy} onClick={main}>{t("Yeni bir çuval", "Start a new sack")} {space}</button>
      <button className={styles.textButton} onClick={() => share().catch(() => say(t("Görsel hazırlanamadı. Tekrar dene.", "Couldn't create the image. Please retry.")))}><Icon name="share" />{t("Özeti paylaş", "Share summary")}</button>
    </div>
  </div>;
  const setupPanel = <div className={`${styles.panel} ${styles.setup}`}>
    <h2>{mode === "edit" ? t("Ritim ve oturum sayısı", "Rhythm and sessions") : t("Bugün nasıl çalışalım?", "How shall we work today?")}</h2>
    <div className={styles.opts}>{presets(busy || !ready)}</div>
    <div className={styles.custom}>
      <div className={styles.line}><span>{labels.goal}</span>{stepper("goal", busy || !ready)}</div>
      {!rhythm && customRows(busy || !ready)}
      <label className={styles.line}><span>{t("Mola bitince otomatik devam", "Continue automatically after breaks")}<small>{t("Mola dolunca yeni oturum kendiliğinden başlar.", "When a break ends, the next session starts by itself.")}</small></span><input className={styles.sw} type="checkbox" role="switch" checked={state.settings.auto} disabled={busy || !ready} onChange={(event) => apply({ auto: event.target.checked })} /></label>
      {(DEV || state.settings.demo) && <label className={`${styles.line} ${styles.dev}`}><span>{t("Hızlı deneme", "Quick demo")}{DEV && <span className={styles.tag}>{t("yalnızca yerelde", "local only")}</span>}<small>{t("1 dakika = 1 saniye. Bildirim gönderilmez.", "1 minute = 1 second. No push reminders.")}</small></span><input className={styles.sw} type="checkbox" role="switch" checked={state.settings.demo} disabled={busy || !ready} onChange={(event) => apply({ demo: event.target.checked })} /></label>}
    </div>
    <div className={styles.actions}><button className={styles.primary} data-setup-done disabled={busy || !ready} onClick={finishSetup}>{mode === "edit" ? t("Tamam", "Done") : t("Devam", "Continue")}</button></div>
  </div>;
  const stage = <div ref={stageRef} className={`${styles.stage} ${pip ? styles.compact : ""}`} data-tone={tone} data-phase={state.phase} data-waiting={waiting && !mode ? "true" : undefined} data-late={elapsed >= 95 * unit ? "stone" : elapsed >= 35 * unit ? "rooted" : ""}>
    <div className={styles.top}>
      <p className={styles.chip}>{chip}</p>
      <p className={styles.when}>{ready && now ? <time dateTime={new Date(now).toISOString()}>{new Date(now).toLocaleDateString(locale, { day: "numeric", month: "long", weekday: "long" })} · {time(now)}</time> : " "}</p>
      {bar}
    </div>
    <div className={styles.body}>
      <div className={styles.scene}>
        <p className={styles.bubble} aria-live="polite">{bubble}</p>
        <button className={`${styles.character} ${styles[pose]} ${move ? styles[move] : ""}`} aria-label={t("Patatese dokun", "Say hello to the potato")} onClick={tap}><span style={drying} /></button>
        <span className={styles.ground} aria-hidden />
      </div>
      {mode ? setupPanel : state.phase === "done" ? donePanel : timerPanel}
    </div>
    {pip && <p style={{ margin: 0, paddingBottom: 16, textAlign: "center" }}><button className={styles.textButton} onClick={() => pip.close()}><Icon name="back" />{t("Ana pencereye dön", "Back to main window")}</button></p>}
  </div>;

  const today = state.stats.date === day(now) ? state.stats : { sessions: 0, focus: 0, walk: 0 };
  const settled = state.phase === "done" ? goal : Math.min(goal, Math.floor(state.progress + 1e-6));
  const side = <aside className={styles.side}>
    <section aria-labelledby="pato-plan">
      <header><h2 id="pato-plan">{t("Bugünün planı", "Today's plan")}</h2><span>{state.phase === "done" ? t("Vardık", "Arrived") : ready && field.at ? t(`${time(field.at)} gibi tarladayız`, `Home around ${time(field.at)}`) : ""}</span></header>
      <p className={styles.rhythm}>{rhythmText}</p>
      <ol className={styles.route}>{rows.map((row) => <li key={`${row.kind}${row.n}`} className={`${row.status === "done" ? styles.done : row.status === "now" ? styles.now : ""} ${row.kind === "field" ? styles.field : ""}`} aria-current={row.status === "now" ? "step" : undefined}>
        <span className={styles.dot}>{row.kind === "field" && <Icon name="home" />}</span>
        <time>{time(row.at)}</time>
        <span className={styles.what}>{row.kind === "field" ? t("Tarla", "The field") : row.kind === "focus" ? `${t("Odak", "Focus")} ${row.n}` : row.long ? t("Uzun mola", "Long break") : t("Mola", "Break")}</span>
        <span className={styles.len}>{row.kind === "field" ? "" : row.status === "now" ? t("şimdi", "now") : row.status === "done" ? t("bitti", "done") : `${Math.round(row.minutes)} ${t("dk", "min")}`}</span>
      </li>)}</ol>
    </section>
    <p className={styles.today}>
      <span className={styles.pips} aria-hidden>{Array.from({ length: goal }, (_, i) => <i key={i} className={i < settled ? styles.full : ""} />)}</span>
      {t("Bugün", "Today")} <b>{today.sessions}</b> {t("oturum", "sessions")}, <b>{Math.round(today.focus)} {t("dk", "min")}</b> {t("odak", "focus")}, <b>{Math.round(today.walk)} {t("dk", "min")}</b> {t("yürüyüş", "walking")}.{state.total > 0 && <> {t("Toplam", "All time")} <b>{state.total}</b> {t("oturum", "sessions")}{state.streak > 0 && <>, {t("seri", "streak")} <b>{state.streak} {t("gün", "days")}</b></>}.</>}
    </p>
    {others}
  </aside>;

  return <main id="main" className={`${styles.app} pt-20 pb-24`}>
    <div className="container-site">
      <header className={styles.head}>
        <BackLink href={english ? "/en/arcade" : "/arcade"} label={t("Tüm oyunlar", "All games")} />
        <h1>Pato</h1>
        <p>{t("Biraz odaklan. Biraz yürü. Kök salma.", "Focus a little. Walk a little. Don't grow roots.")}</p>
      </header>
      {state.settings.demo && <p className={styles.demo}>{t("Hızlı deneme açık: 1 dakika = 1 saniye. Bildirim gönderilmez.", "Demo mode: 1 minute = 1 second. No push reminders.")}</p>}
      <div className={styles.layout}>
        <section className={styles.card} aria-label={t("Sayaç", "Timer")}>{pip ? <div className={styles.away}><p>{t("Patates köşe penceresinde.", "Your potato is in the compact window.")}</p><button className={styles.mini} onClick={() => pip.close()}>{t("Buraya geri al", "Bring it back")}</button></div> : stage}</section>
        {pip && createPortal(stage, pip.document.body)}
        {side}
        <section className={styles.rules} aria-labelledby="pato-rules">
          <h2 id="pato-rules">{t("Üç kural", "Three rules")}</h2>
          <dl>
            <div><dt>{t("Mola kendiliğinden başlamaz", "Breaks don't start by themselves")}</dt><dd>{t("Süre dolunca Pato bekler. Sen kalkınca mola başlar, yürüdükçe tarlaya yaklaşırsınız.", "When time is up, Pato waits. The break starts when you get up, and walking brings you both closer to the field.")}</dd></div>
            <div><dt>{t("Yüzde 60 çizgisi", "The 60% line")}</dt><dd>{t("Sürenin %60'ı dolmadan kalkarsan oturum sayılmaz; cetveldeki çizgi orayı gösterir.", "Get up before 60% of the time and the session doesn't count; the line on the ruler marks that point.")}</dd></div>
            <div><dt>{t("Erken dönmek serbest", "Coming back early is fine")}</dt><dd>{t("Moladan erken dönersen yol o kadar ilerler. Bir kez de 5 dakika erteleyebilirsin.", "Return early and the journey advances that much. You can also snooze once, for 5 minutes.")}</dd></div>
          </dl>
          <p className={styles.credit}>{t("Pofi'nin mola arkadaşlığı fikrinden ilhamla; özgün patates karakteri ve bağımsız uygulama.", "Inspired by Pofi's break companion idea, with an original potato character and independent implementation.")} <a className="underline underline-offset-4" href="https://barisozcan.com/pofi/" target="_blank" rel="noreferrer">Pofi ↗</a></p>
        </section>
      </div>
      {pip && <p className={styles.status} role="status">{message}</p>}
    </div>
  </main>;
}
