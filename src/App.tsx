import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import type { ChangeEvent, CSSProperties, KeyboardEvent } from "react";
import type { Feed, Post, SortKey } from "./types";

const DATA_URL = `${import.meta.env.BASE_URL}data/doom-meme-posts.json`;
const BG_URL = `${import.meta.env.BASE_URL}doom-mocking-bg-v2.jpg`;
const SPONGEBOB_FILTER = /spongebob|bikini bottom|krabby patty/i;

const SORTS: { key: SortKey; label: string }[] = [
  { key: "engagement", label: "🔥 ToTaL eNgAgEmEnT" },
  { key: "likes", label: "❤️ LiKeS" },
  { key: "reposts", label: "🔁 RePoStS" },
  { key: "replies", label: "💬 RePlIeS" },
  { key: "quotes", label: "🗨️ QuOtEs" },
  { key: "views", label: "👀 ViEwS" },
];
const BADGES = ["0 IQ MASTERPLAN", "BRO THOUGHT HE COOKED", "CERTIFIED DOOM MOMENT", "CHAT IS THIS REAL", "SKILL ISSUE, VICTOR", "PLAN?? WHAT PLAN??", "L + RATIO + BATTLEWORLD"];
const STICKERS = ["#ff2bd6", "#b6ff00", "#00f0ff", "#ffe600", "#ff6a00", "#a855f7"];
const FONT = '"Comic Sans MS", "Comic Sans", "Chalkboard SE", "Comic Neue", cursive';

function mockCase(s: string): string {
  let i = 0;
  return s.replace(/[a-z]/gi, (c) => (i++ % 2 === 0 ? c.toLowerCase() : c.toUpperCase()));
}
function fmt(n: number): string { return n.toLocaleString("en-US"); }
function mytLabel(iso: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return iso;
  const d = new Date(t + 8 * 3600e3);
  const M = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const h = d.getUTCHours();
  return d.getUTCDate() + " " + M[d.getUTCMonth()] + " " + d.getUTCFullYear() + ", " + (h % 12 || 12) + ":" + String(d.getUTCMinutes()).padStart(2, "0") + " " + (h < 12 ? "AM" : "PM") + " MYT";
}
function mentionsSpongeBob(p: Post): boolean {
  const blob = [p.text, p.name, p.username, ...(p.tags ?? [])].join(" ");
  return SPONGEBOB_FILTER.test(blob);
}

/* ---------------- Web Audio brainrot soundboard ---------------- */
type SoundName = "boom" | "airhorn" | "trombone" | "honk";
let audioCtx: AudioContext | null = null;
function ctx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  const AC = w.AudioContext ?? w.webkitAudioContext;
  if (!AC) return null;
  if (!audioCtx) audioCtx = new AC();
  if (audioCtx.state === "suspended") void audioCtx.resume();
  return audioCtx;
}
function tone(c: AudioContext, type: OscillatorType, f0: number, f1: number, start: number, dur: number, gain: number) {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, start);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), start + dur);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(gain, start + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  o.connect(g).connect(c.destination);
  o.start(start);
  o.stop(start + dur + 0.05);
}
function playSound(name: SoundName) {
  const c = ctx();
  if (!c) return;
  const t = c.currentTime;
  if (name === "boom") {
    tone(c, "sine", 160, 28, t, 0.9, 1.0);
    tone(c, "triangle", 90, 30, t, 0.6, 0.5);
  } else if (name === "airhorn") {
    for (let i = 0; i < 3; i++) {
      const s = t + i * 0.28;
      tone(c, "sawtooth", 420, 440, s, 0.22, 0.25);
      tone(c, "square", 630, 660, s, 0.22, 0.15);
    }
  } else if (name === "trombone") {
    const notes = [233, 220, 208, 196];
    notes.forEach((n, i) => tone(c, "sawtooth", n, i === 3 ? n * 0.94 : n, t + i * 0.38, i === 3 ? 0.9 : 0.34, 0.25));
  } else {
    tone(c, "square", 300, 520, t, 0.12, 0.3);
    tone(c, "square", 520, 280, t + 0.12, 0.18, 0.3);
  }
}

/* ---------------- Endless runner widget ---------------- */
interface Obstacle { x: number; w: number; h: number; label: string }
interface RunnerState { y: number; vy: number; obs: Obstacle[]; speed: number; dist: number; dead: boolean; spawn: number; t: number }
const OBS_LABELS = ["PLOT HOLE", "BATTLEWORLD??", "OFFSCREEN", "INCURSION", "MULTIVERSE", "0 IQ PLAN"];

function Runner({ chaos }: { chaos: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [running, setRunning] = useState(true);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const st = useRef<RunnerState>({ y: 0, vy: 0, obs: [], speed: 4, dist: 0, dead: false, spawn: 60, t: 0 });
  const runRef = useRef(running);
  runRef.current = running;
  const chaosRef = useRef(chaos);
  chaosRef.current = chaos;

  const jump = useCallback(() => {
    const s = st.current;
    if (s.dead) { st.current = { y: 0, vy: 0, obs: [], speed: 4, dist: 0, dead: false, spawn: 60, t: 0 }; setScore(0); playSound("honk"); return; }
    if (s.y <= 0.01) { s.vy = 11.5; playSound("honk"); }
  }, []);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const g = cv.getContext("2d");
    if (!g) return;
    let raf = 0;
    const W = cv.width, H = cv.height, ground = H - 26;
    const draw = () => {
      const s = st.current;
      const live = runRef.current;
      if (live && !s.dead) {
        s.t++;
        const mult = 0.6 + chaosRef.current / 60;
        s.speed = (4 + s.dist / 900) * mult;
        s.dist += s.speed;
        s.vy -= 0.62;
        s.y = Math.max(0, s.y + s.vy);
        if (s.y === 0 && s.vy < 0) s.vy = 0;
        s.spawn--;
        if (s.spawn <= 0) {
          const h = 18 + Math.random() * 26;
          s.obs.push({ x: W + 10, w: 16 + Math.random() * 18, h, label: OBS_LABELS[Math.floor(Math.random() * OBS_LABELS.length)] });
          s.spawn = 55 + Math.random() * 70;
        }
        for (const o of s.obs) o.x -= s.speed;
        s.obs = s.obs.filter((o) => o.x + o.w > -5);
        const px = 34, pw = 24;
        for (const o of s.obs) {
          if (o.x < px + pw && o.x + o.w > px && s.y < o.h - 2) { s.dead = true; setBest((b) => Math.max(b, Math.floor(s.dist / 10))); playSound("trombone"); }
        }
        if (s.t % 6 === 0) setScore(Math.floor(s.dist / 10));
      }
      const sky = g.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, "#ff00c8"); sky.addColorStop(0.55, "#5b00ff"); sky.addColorStop(1, "#00e5ff");
      g.fillStyle = sky; g.fillRect(0, 0, W, H);
      g.fillStyle = "rgba(255,255,0,0.25)";
      for (let i = 0; i < 8; i++) { const x = ((i * 60 - (s.dist * 0.5)) % (W + 60) + W + 60) % (W + 60) - 30; g.fillRect(x, 0, 14, H); }
      g.fillStyle = "#b6ff00"; g.fillRect(0, ground, W, H - ground);
      g.fillStyle = "#111"; for (let i = 0; i < 20; i++) { const x = ((i * 24 - s.dist) % (W + 24) + W + 24) % (W + 24) - 12; g.fillRect(x, ground + 8, 12, 4); }
      for (const o of s.obs) {
        g.fillStyle = "#39ff14"; g.strokeStyle = "#000"; g.lineWidth = 2;
        g.fillRect(o.x, ground - o.h, o.w, o.h); g.strokeRect(o.x, ground - o.h, o.w, o.h);
        g.fillStyle = "#fff"; g.fillRect(o.x + 3, ground - o.h + 4, 4, 4);
        g.save(); g.translate(o.x + o.w / 2, ground - o.h - 4); g.rotate(-0.15);
        g.font = "bold 9px " + FONT; g.fillStyle = "#ffe600"; g.strokeStyle = "#000"; g.lineWidth = 3;
        g.strokeText(o.label, -20, 0); g.fillText(o.label, -20, 0); g.restore();
      }
      const px = 34, top = ground - 30 - s.y;
      g.fillStyle = "#1f7a1f"; g.beginPath(); g.moveTo(px - 4, top + 30); g.lineTo(px + 12, top - 2); g.lineTo(px + 28, top + 30); g.closePath(); g.fill();
      g.fillStyle = "#b9c0c7"; g.fillRect(px + 4, top + 4, 16, 14);
      g.fillStyle = "#000"; g.fillRect(px + 7, top + 8, 4, 4); g.fillRect(px + 14, top + 8, 4, 4);
      const leg = live && !s.dead ? Math.sin(s.t * 0.5) * 4 : 0;
      g.fillStyle = "#333"; g.fillRect(px + 4, top + 28, 6, 4 + leg); g.fillRect(px + 15, top + 28, 6, 4 - leg);
      g.font = "bold 13px " + FONT; g.fillStyle = "#fff"; g.strokeStyle = "#000"; g.lineWidth = 3;
      const hud = "SCORE " + Math.floor(s.dist / 10) + "  BEST " + best;
      g.strokeText(hud, 8, 18); g.fillText(hud, 8, 18);
      if (s.dead) {
        g.font = "bold 20px " + FONT; g.fillStyle = "#ffe600";
        g.strokeText("DOOM GOT RATIO'D", 40, H / 2); g.fillText("DOOM GOT RATIO'D", 40, H / 2);
        g.font = "bold 12px " + FONT; g.fillStyle = "#fff"; g.fillText("tap / space to cope again", 70, H / 2 + 20);
      } else if (!live) {
        g.font = "bold 18px " + FONT; g.fillStyle = "#ffe600"; g.strokeText("PAUSED (COWARD)", 80, H / 2); g.fillText("PAUSED (COWARD)", 80, H / 2);
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [best]);

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => { if (e.key === " " || e.key === "ArrowUp") { e.preventDefault(); jump(); } };
  return (
    <div className="br-runner" tabIndex={0} onKeyDown={onKey} style={{ outline: "none" }}>
      <div className="br-runner-title">🏃 sUbWaY sUrFeRs bRaIn fUeL 🏃</div>
      <canvas ref={ref} width={320} height={190} onClick={jump} onPointerDown={(e) => { if (e.pointerType !== "mouse") jump(); }} style={{ width: "100%", height: "auto", display: "block", borderRadius: 10, cursor: "pointer", border: "3px solid #000" }} />
      <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
        <button className="br-btn" onClick={jump}>⬆️ JUMP / RETRY</button>
        <button className="br-btn" onClick={() => setRunning((r) => !r)}>{running ? "⏸️ PAUSE CHAOS" : "▶️ RESUME CHAOS"}</button>
      </div>
      <div style={{ fontSize: 11, marginTop: 4 }}>score {score} · tap canvas, or focus + space</div>
    </div>
  );
}

/* ---------------- Post card ---------------- */
function PostCard({ p, rank, sortKey }: { p: Post; rank: number; sortKey: SortKey }) {
  const [open, setOpen] = useState(false);
  const long = p.text.length > 420;
  const shown = long && !open ? p.text.slice(0, 400).trimEnd() + "…" : p.text;
  const tilt = ((rank * 37) % 7) - 3;
  const color = STICKERS[rank % STICKERS.length];
  const badge = BADGES[rank % BADGES.length];
  const parts: { k: SortKey; label: string; v: number; c: string }[] = [
    { k: "likes", label: "❤️", v: p.likes, c: "#ff2bd6" },
    { k: "reposts", label: "🔁", v: p.reposts, c: "#b6ff00" },
    { k: "replies", label: "💬", v: p.replies, c: "#00f0ff" },
    { k: "quotes", label: "🗨️", v: p.quotes, c: "#ffe600" },
  ];
  const maxPart = Math.max(1, p.likes, p.reposts, p.replies, p.quotes);
  return (
    <article className="br-card" style={{ transform: "rotate(" + tilt + "deg)", borderColor: color }}>
      <div className="br-rank" style={{ background: color }}>#{rank}</div>
      <div className="br-badge">{badge}</div>
      <div className="br-author">
        <span className="br-name">{p.name}</span> <span className="br-handle">@{p.username}</span>
      </div>
      <div className="br-time">🕒 {p.createdAtMyt}</div>
      <p className="br-text">{shown}</p>
      {long && <button className="br-linkbtn" onClick={() => setOpen((o) => !o)}>{open ? "▲ less yapping" : "▼ read the whole yap"}</button>}
      <div className="br-bars">
        {parts.map((x) => (
          <div key={x.k} className="br-barrow" style={{ fontWeight: sortKey === x.k ? 900 : 400 }}>
            <span style={{ width: 22 }}>{x.label}</span>
            <span className="br-bartrack"><span className="br-bar" style={{ width: Math.max(2, (x.v / maxPart) * 100) + "%", background: x.c }} /></span>
            <span style={{ width: 52, textAlign: "right" }}>{fmt(x.v)}</span>
          </div>
        ))}
      </div>
      <div className="br-meta">
        <span className="br-total">🔥 {fmt(p.engagement)} total</span>
        <span>👀 {fmt(p.views)} views</span>
      </div>
      <div className="br-tags">{(p.tags ?? []).map((t) => <span key={t} className="br-tag">{t}</span>)}</div>
      <a className="br-open" href={p.url} target="_blank" rel="noopener noreferrer">👉 oPeN oN x 👈</a>
    </article>
  );
}

export default function App() {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>("engagement");
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState("All");
  const [brainrot, setBrainrot] = useState(70);
  const [showRunner, setShowRunner] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetch(DATA_URL)
      .then(async (res) => {
        if (!res.ok) throw new Error("Could not load posts (" + res.status + ")");
        return (await res.json()) as Feed;
      })
      .then((data) => {
        if (!cancelled) setFeed(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : "Could not load posts");
      });
    return () => { cancelled = true; };
  }, []);

  const posts = useMemo(() => {
    const raw = Array.isArray(feed?.posts) ? feed.posts : [];
    return raw.filter((p) => !mentionsSpongeBob(p));
  }, [feed]);

  const allTags = useMemo(() => {
    const s = new Set<string>();
    for (const p of posts) for (const t of p.tags ?? []) s.add(t);
    return ["All", ...[...s].sort()];
  }, [posts]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return posts
      .filter((p) => tag === "All" || (p.tags ?? []).includes(tag))
      .filter((p) => !q || (p.text + " " + p.name + " @" + p.username).toLowerCase().includes(q))
      .slice()
      .sort((a, b) => (b[sortKey] ?? 0) - (a[sortKey] ?? 0) || b.engagement - a.engagement);
  }, [posts, sortKey, query, tag]);

  const totals = useMemo(() => {
    const t = { likes: 0, reposts: 0, replies: 0, quotes: 0, views: 0, engagement: 0 };
    for (const p of posts) { t.likes += p.likes; t.reposts += p.reposts; t.replies += p.replies; t.quotes += p.quotes; t.views += p.views; t.engagement += p.engagement; }
    return t;
  }, [posts]);

  const topChart = useMemo(() => posts.slice().sort((a, b) => b.engagement - a.engagement).slice(0, 10), [posts]);
  const chartMax = Math.max(1, ...topChart.map((p) => p.engagement));
  const doomIq = Math.max(0, Math.round(100 - brainrot * 0.97));
  const iqLabel = brainrot < 20 ? "doom is cooking (allegedly)" : brainrot < 50 ? "plan has holes" : brainrot < 80 ? "bro thought he cooked" : "0 IQ MASTERPLAN ACHIEVED";

  const dates = posts.map((p) => p.createdAt).sort();
  const range = dates.length ? mytLabel(dates[0]) + " → " + mytLabel(dates[dates.length - 1]) : "";
  const marquee = "🤡 DR DOOM'S PLAN EXPLAINED: ??? → PROFIT → BATTLEWORLD?? 💀 · CHAT IS THIS REAL · BRO THOUGHT HE COOKED · 0 IQ MASTERPLAN · CERTIFIED DOOM MOMENT · ";

  const css = `
.br-root { font-family: ${FONT}; color: #fff; min-height: 100vh; position: relative; overflow-x: hidden; }
.br-bg { position: fixed; inset: 0; z-index: 0; width: 100vw; height: 100vh; object-fit: cover; object-position: center; }
.br-dim { position: fixed; inset: 0; z-index: 1; background: radial-gradient(ellipse at center, rgba(10,0,30,0.3), rgba(0,0,0,0.62)); }
.br-content { position: relative; z-index: 2; padding: 0 16px 60px; }
.br-marquee { overflow: hidden; white-space: nowrap; background: repeating-linear-gradient(90deg, #ffe600 0 40px, #ff2bd6 40px 80px); color: #000; font-weight: 900; font-size: 20px; padding: 6px 0; border-top: 4px dashed #000; border-bottom: 4px dashed #000; }
.br-marquee span { display: inline-block; animation: br-scroll 14s linear infinite; }
@keyframes br-scroll { from { transform: translateX(0); } to { transform: translateX(-50%); } }
@keyframes br-flash { 0%, 49% { opacity: 1; } 50%, 100% { opacity: 0.25; } }
@keyframes br-wobble { 0% { transform: rotate(-2deg) scale(1); } 50% { transform: rotate(2deg) scale(1.04); } 100% { transform: rotate(-2deg) scale(1); } }
@keyframes br-hue { from { filter: hue-rotate(0deg); } to { filter: hue-rotate(360deg); } }
@keyframes br-shake { 0%,100% { transform: translate(0,0); } 25% { transform: translate(-2px,1px); } 75% { transform: translate(2px,-1px); } }
.br-title { text-align: center; font-size: clamp(34px, 7vw, 84px); line-height: 1; margin: 18px 0 6px; font-weight: 900; color: #b6ff00; -webkit-text-stroke: 3px #ff00c8; text-shadow: 6px 6px 0 #000, 0 0 24px #00f0ff; animation: br-wobble 1.6s ease-in-out infinite; }
.br-sub { text-align: center; font-size: 18px; color: #ffe600; text-shadow: 2px 2px 0 #000; margin: 0 0 10px; }
.br-badges { display: flex; flex-wrap: wrap; gap: 10px; justify-content: center; margin: 10px 0 16px; }
.br-flash { font-weight: 900; padding: 4px 10px; border: 3px solid #000; border-radius: 999px; animation: br-flash 0.8s steps(1) infinite, br-hue 3s linear infinite; box-shadow: 3px 3px 0 #000; }
.br-panel { background: rgba(8, 4, 20, 0.9); border: 4px solid #00f0ff; border-radius: 18px; padding: 14px; box-shadow: 6px 6px 0 #ff2bd6; }
.br-h2 { font-size: 26px; margin: 0 0 10px; color: #ff6a00; -webkit-text-stroke: 1px #000; text-shadow: 3px 3px 0 #000; }
.br-controls { display: grid; grid-template-columns: 1.3fr 1fr; gap: 14px; margin-bottom: 16px; }
.br-btn { font-family: ${FONT}; font-weight: 900; cursor: pointer; border: 3px solid #000; border-radius: 12px; padding: 6px 10px; background: #ffe600; color: #000; box-shadow: 3px 3px 0 #000; }
.br-btn:hover { transform: translate(-1px,-1px) rotate(-2deg); }
.br-btn.on { background: #ff2bd6; color: #fff; }
.br-input { font-family: ${FONT}; font-size: 16px; padding: 6px 10px; border-radius: 10px; border: 3px solid #b6ff00; background: #000; color: #b6ff00; width: 100%; box-sizing: border-box; }
.br-stats { display: grid; grid-template-columns: repeat(6, 1fr); gap: 10px; margin-bottom: 16px; }
.br-stat { text-align: center; padding: 10px 4px; border: 3px solid #000; border-radius: 14px; box-shadow: 4px 4px 0 #000; color: #000; font-weight: 900; animation: br-wobble 3s ease-in-out infinite; }
.br-stat b { display: block; font-size: 26px; }
.br-main { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 16px; align-items: start; }
.br-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 22px; padding: 10px 4px; }
.br-card { position: relative; background: rgba(12, 6, 28, 0.94); border: 4px solid; border-radius: 16px; padding: 30px 14px 14px; box-shadow: 7px 7px 0 rgba(0,0,0,0.9), 0 0 18px rgba(182,255,0,0.35); transition: transform 0.2s; }
.br-card:hover { transform: rotate(0deg) scale(1.03) !important; z-index: 3; }
.br-rank { position: absolute; top: -16px; left: -12px; color: #000; font-weight: 900; font-size: 22px; padding: 2px 10px; border: 3px solid #000; border-radius: 10px; transform: rotate(-10deg); }
.br-badge { position: absolute; top: -12px; right: -6px; background: #ff2bd6; color: #fff; font-size: 11px; font-weight: 900; padding: 3px 8px; border: 2px solid #000; transform: rotate(6deg); animation: br-flash 1.2s steps(1) infinite; }
.br-author { font-size: 18px; }
.br-name { font-weight: 900; color: #ffe600; }
.br-handle { color: #00f0ff; }
.br-time { font-size: 12px; color: #ccc; margin-bottom: 6px; }
.br-text { white-space: pre-wrap; overflow-wrap: anywhere; font-size: 15px; line-height: 1.35; margin: 6px 0; color: #fff; }
.br-linkbtn { background: none; border: none; color: #b6ff00; font-family: ${FONT}; cursor: pointer; text-decoration: underline; padding: 0; font-size: 13px; }
.br-bars { margin: 8px 0; display: grid; gap: 3px; }
.br-barrow { display: flex; align-items: center; gap: 6px; font-size: 13px; }
.br-bartrack { flex: 1; height: 10px; background: #222; border: 1px solid #555; border-radius: 6px; overflow: hidden; }
.br-bar { display: block; height: 100%; }
.br-meta { display: flex; justify-content: space-between; font-size: 14px; margin-top: 4px; }
.br-total { color: #ff6a00; font-weight: 900; }
.br-tags { display: flex; gap: 6px; flex-wrap: wrap; margin: 6px 0; }
.br-tag { font-size: 11px; background: #a855f7; color: #fff; border: 2px solid #000; border-radius: 8px; padding: 1px 6px; }
.br-open { display: inline-block; margin-top: 4px; background: #b6ff00; color: #000; font-weight: 900; text-decoration: none; padding: 5px 10px; border: 3px solid #000; border-radius: 10px; box-shadow: 3px 3px 0 #000; }
.br-side { position: sticky; top: 10px; display: grid; gap: 14px; }
.br-runner { background: rgba(8,4,20,0.92); border: 4px solid #ffe600; border-radius: 16px; padding: 10px; box-shadow: 6px 6px 0 #ff6a00; }
.br-runner-title { text-align: center; font-weight: 900; color: #ffe600; margin-bottom: 6px; animation: br-shake 0.4s infinite; }
.br-chart-row { display: grid; grid-template-columns: 92px 1fr 56px; gap: 6px; align-items: center; font-size: 12px; margin: 4px 0; }
.br-stack { display: flex; height: 16px; border: 2px solid #000; border-radius: 6px; overflow: hidden; background: #111; }
.br-legend { display: flex; gap: 10px; flex-wrap: wrap; font-size: 12px; margin-top: 6px; }
.br-meter { height: 26px; border: 3px solid #000; border-radius: 14px; background: #111; overflow: hidden; position: relative; }
.br-meter > div { height: 100%; background: linear-gradient(90deg, #b6ff00, #ffe600, #ff6a00, #ff2bd6); transition: width 0.2s; }
.br-sound { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.br-empty { text-align: center; padding: 30px; font-size: 22px; color: #ffe600; }
input[type=range] { width: 100%; accent-color: #ff2bd6; }
@media (max-width: 980px) { .br-main { grid-template-columns: 1fr; } .br-side { position: static; } .br-controls { grid-template-columns: 1fr; } .br-stats { grid-template-columns: repeat(3, 1fr); } }
@media (max-width: 520px) { .br-stats { grid-template-columns: repeat(2, 1fr); } }
`;

  const rootStyle: CSSProperties = { fontFamily: FONT };

  return (
    <div className="br-root" style={rootStyle}>
      <style>{css}</style>
      <img className="br-bg" src={BG_URL} alt="" aria-hidden="true" />
      <div className="br-dim" aria-hidden="true" />
      <div className="br-marquee"><span>{marquee + marquee + marquee + marquee}</span></div>
      <div className="br-content">
        <h1 className="br-title">{mockCase("Doomsday Roast Board")}</h1>
        <p className="br-sub">🔥 tHe pAsT wEeK oF x pOsTs rOaStInG <i>Avengers: Doomsday</i> &amp; dR dOoM's sIlLy lItTlE pLaN 🔥</p>
        <div className="br-badges">
          {BADGES.slice(0, 5).map((b, i) => <span key={b} className="br-flash" style={{ background: STICKERS[i % STICKERS.length], color: "#000", animationDelay: i * 0.15 + "s" }}>{b}</span>)}
        </div>

        {loadError ? (
          <div className="br-panel br-empty">{loadError}</div>
        ) : !feed ? (
          <div className="br-panel br-empty">loading the roast feed…</div>
        ) : (
          <>
            <div className="br-stats">
              {[
                { l: "🧾 RoAsT pOsTs", v: posts.length, c: "#ffe600" },
                { l: "🔥 ToTaL eNgAgEmEnT", v: totals.engagement, c: "#ff2bd6" },
                { l: "❤️ LiKeS", v: totals.likes, c: "#b6ff00" },
                { l: "🔁 RePoStS", v: totals.reposts, c: "#00f0ff" },
                { l: "💬 RePlIeS", v: totals.replies, c: "#ff6a00" },
                { l: "🗨️ QuOtEs", v: totals.quotes, c: "#c084fc" },
              ].map((s) => <div key={s.l} className="br-stat" style={{ background: s.c }}><b>{fmt(s.v)}</b>{s.l}</div>)}
            </div>
            <p style={{ textAlign: "center", fontSize: 13, color: "#ddd", marginTop: -6 }}>
              Posts from {range || "the past week"} · last refreshed {mytLabel(feed.updatedAt)} · engagement = likes + reposts + replies + quotes · refreshes daily
            </p>

            <div className="br-controls">
              <div className="br-panel" style={{ borderColor: "#b6ff00" }}>
                <h2 className="br-h2">🎛️ sOrT &amp; fIlTeR</h2>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
                  {SORTS.map((s) => <button key={s.key} className={"br-btn" + (sortKey === s.key ? " on" : "")} onClick={() => setSortKey(s.key)}>{s.label}</button>)}
                </div>
                <input className="br-input" placeholder="🔍 search roasts, users, keywords…" value={query} onChange={(e: ChangeEvent<HTMLInputElement>) => setQuery(e.target.value)} />
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                  {allTags.map((t) => <button key={t} className={"br-btn" + (tag === t ? " on" : "")} onClick={() => setTag(t)}>{t === "All" ? "🌈 All" : "🏷️ " + t}</button>)}
                </div>
                <div style={{ marginTop: 6, fontSize: 13 }}>showing {visible.length} of {posts.length} · sorted by {SORTS.find((s) => s.key === sortKey)?.label}</div>
              </div>
              <div className="br-panel" style={{ borderColor: "#ff2bd6" }}>
                <h2 className="br-h2">🧠 dR dOoM pLaN iq mEtEr</h2>
                <div className="br-meter"><div style={{ width: brainrot + "%" }} /></div>
                <input type="range" min={0} max={100} value={brainrot} onChange={(e: ChangeEvent<HTMLInputElement>) => setBrainrot(Number(e.target.value))} aria-label="Brainrot overload" />
                <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 900 }}>
                  <span>bRaInRoT oVeRlOaD: {brainrot}%</span>
                  <span style={{ color: "#b6ff00" }}>pLaN iq: {doomIq}</span>
                </div>
                <div style={{ textAlign: "center", fontSize: 20, fontWeight: 900, color: "#ffe600", marginTop: 4 }}>{iqLabel}</div>
                <div style={{ fontSize: 12, marginTop: 4 }}>crank it up = more chaos in the runner, lower Doom IQ 📉</div>
              </div>
            </div>

            <div className="br-main">
              <div>
                {visible.length === 0 ? (
                  <div className="br-panel br-empty">no roasts match that filter 💀 try "All"</div>
                ) : (
                  <div className="br-grid">
                    {visible.map((p, i) => <PostCard key={p.id} p={p} rank={i + 1} sortKey={sortKey} />)}
                  </div>
                )}
              </div>
              <aside className="br-side">
                {showRunner ? <Runner chaos={brainrot} /> : null}
                <button className="br-btn" onClick={() => setShowRunner((s) => !s)}>{showRunner ? "🙈 hIdE rUnNeR" : "🏃 sHoW rUnNeR"}</button>
                <div className="br-panel" style={{ borderColor: "#ff6a00" }}>
                  <h2 className="br-h2">🔊 bRaInRoT sOuNdBoArD</h2>
                  <div className="br-sound">
                    <button className="br-btn" onClick={() => playSound("boom")}>💥 VINE BOOM</button>
                    <button className="br-btn" onClick={() => playSound("airhorn")}>📢 AIRHORN</button>
                    <button className="br-btn" onClick={() => playSound("trombone")}>🎺 SAD TROMBONE</button>
                    <button className="br-btn" onClick={() => playSound("honk")}>🤡 CLOWN HONK</button>
                  </div>
                </div>
                <div className="br-panel" style={{ borderColor: "#a855f7" }}>
                  <h2 className="br-h2">📊 tOp 10 rOaStS</h2>
                  {topChart.map((p) => (
                    <div key={p.id} className="br-chart-row">
                      <a href={p.url} target="_blank" rel="noopener noreferrer" style={{ color: "#00f0ff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>@{p.username}</a>
                      <div className="br-stack" title={"likes " + p.likes + ", reposts " + p.reposts + ", replies " + p.replies + ", quotes " + p.quotes}>
                        <span style={{ width: (p.likes / chartMax) * 100 + "%", background: "#ff2bd6" }} />
                        <span style={{ width: (p.reposts / chartMax) * 100 + "%", background: "#b6ff00" }} />
                        <span style={{ width: (p.replies / chartMax) * 100 + "%", background: "#00f0ff" }} />
                        <span style={{ width: (p.quotes / chartMax) * 100 + "%", background: "#ffe600" }} />
                      </div>
                      <span style={{ textAlign: "right", fontWeight: 900 }}>{fmt(p.engagement)}</span>
                    </div>
                  ))}
                  <div className="br-legend">
                    <span><span style={{ color: "#ff2bd6" }}>■</span> likes</span>
                    <span><span style={{ color: "#b6ff00" }}>■</span> reposts</span>
                    <span><span style={{ color: "#00f0ff" }}>■</span> replies</span>
                    <span><span style={{ color: "#ffe600" }}>■</span> quotes</span>
                  </div>
                  <div className="br-legend" style={{ marginTop: 8 }}>
                    {(["likes", "reposts", "replies", "quotes"] as const).map((k) => <span key={k}>{k}: {totals.engagement ? Math.round((totals[k] / totals.engagement) * 100) : 0}%</span>)}
                  </div>
                </div>
              </aside>
            </div>
          </>
        )}
      </div>
      <div className="br-marquee" style={{ position: "relative", zIndex: 2 }}><span>{marquee + marquee + marquee + marquee}</span></div>
    </div>
  );
}
