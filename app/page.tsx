"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import "./marketing.css";
import { PLANS } from "@/lib/plans";

type Line = { who: "r" | "c"; text: string; start: number; end: number };
type Action = [number, string, string, string];
type CallId = "plumbing" | "electrical" | "hvac";
type Call = {
  tab: string;
  biz: string;
  caller: string;
  note: string;
  actions: Action[];
  src: string;
  duration: number;
  peaks: number[];
  lines: Line[];
};

const CALLS: Record<CallId, Call> = {
  plumbing: {
    tab: "Emergency plumber",
    biz: "Northside Plumbing",
    caller: "Ken Ito",
    note: "New caller, 11:18 pm",
    actions: [
      [1, "alert", "Marked as urgent", "Active leak through a ceiling"],
      [3, "user", "New contact saved", "Ken Ito, main water valve off"],
      [5, "pin", "Job address taken", "18 Wattle Street"],
      [6, "phone", "Put through to on-call", "Plumber has the address and summary"],
    ],
    src: "/demo-calls/plumbing.wav",
    duration: 47.05,
    peaks: [0.22, 0.14, 0.25, 0.25, 0.11, 0.14, 0.12, 0.13, 0.17, 0.08, 0.37, 0.32, 0.39, 0.34, 0.31, 0.12, 0.08, 0.37, 0.23, 0.1, 0.08, 0.15, 0.12, 0.08, 0.14, 0.12, 0.17, 0.1, 0.14, 0.08, 0.08, 0.35, 0.42, 0.39, 0.3, 0.29, 0.12, 0.15, 0.2, 0.11, 0.14, 0.15, 0.11, 0.08, 0.12, 0.13, 0.3, 0.31, 0.22, 0.3, 0.26, 0.19, 0.24, 0.11, 0.15, 0.14, 0.18, 0.19, 0.13, 0.14, 0.08, 0.16, 0.14, 0.08, 0.14, 0.08, 0.43, 0.12, 0.45, 0.08],
    lines: [
      { who: "r", text: "Northside Plumbing, this is Ringly, the AI receptionist. What's going on?", start: 0.0, end: 6.35 },
      { who: "c", text: "There's water coming through my kitchen ceiling. It's getting worse!", start: 6.8, end: 12.7 },
      { who: "r", text: "Okay, let's slow it down. If you can reach the main water valve safely, turn it off now.", start: 13.15, end: 20.45 },
      { who: "c", text: "Hang on. Yep, got it. It's easing off.", start: 20.9, end: 24.1 },
      { who: "r", text: "Good. Stay clear of any lights or outlets near the leak. What's the address?", start: 24.55, end: 30.95 },
      { who: "c", text: "Eighteen Wattle Street. I'm Ken.", start: 31.4, end: 34.25 },
      { who: "r", text: "Thanks, Ken. This is urgent, so I'm putting you through to the on-call plumber now. He'll have your address and what's happened.", start: 34.7, end: 43.95 },
      { who: "c", text: "Legend. Thank you.", start: 44.4, end: 47.05 },
    ],
  },
  electrical: {
    tab: "Electrician",
    biz: "Bright Spark Electric",
    caller: "Dana Reyes",
    note: "New customer, 2:14 pm",
    actions: [
      [3, "calendar", "Checked the calendar", "Found openings Thursday and Friday"],
      [5, "user", "New contact saved", "Dana Reyes, flickering lights, no burning smell"],
      [6, "check", "Appointment booked", "Friday 1:00 pm, 45 minutes"],
      [6, "chat", "Text sent to Dana", "Confirmation, plus a reminder the day before"],
    ],
    src: "/demo-calls/electrical.wav",
    duration: 49.8,
    peaks: [0.13, 0.1, 0.17, 0.08, 0.21, 0.11, 0.11, 0.08, 0.11, 0.08, 0.31, 0.33, 0.18, 0.15, 0.16, 0.24, 0.16, 0.22, 0.16, 0.09, 0.14, 0.1, 0.08, 0.1, 0.13, 0.1, 0.1, 0.11, 0.08, 0.12, 0.19, 0.18, 0.11, 0.15, 0.22, 0.11, 0.08, 0.08, 0.13, 0.09, 0.08, 0.18, 0.09, 0.08, 0.14, 0.08, 0.22, 0.17, 0.22, 0.28, 0.18, 0.27, 0.11, 0.08, 0.08, 0.11, 0.08, 0.14, 0.1, 0.08, 0.09, 0.13, 0.08, 0.08, 0.08, 0.08, 0.08, 0.18, 0.15, 0.15],
    lines: [
      { who: "r", text: "Thanks for calling Bright Spark Electric. This is Ringly, the AI receptionist. How can I help?", start: 0.0, end: 6.85 },
      { who: "c", text: "Hi, a couple of our lights have started flickering and there's a faint buzzing. Could someone take a look this week?", start: 7.3, end: 13.95 },
      { who: "r", text: "Good thing you called. Is there any burning smell, or do any outlets feel warm?", start: 14.4, end: 20.6 },
      { who: "c", text: "No smell, just the flickering and the buzz.", start: 21.05, end: 25.85 },
      { who: "r", text: "Okay, that can wait a day or two then. I have Thursday at ten, or Friday at one. Which suits you?", start: 26.3, end: 34.2 },
      { who: "c", text: "Friday works. It's Dana Reyes.", start: 34.65, end: 38.35 },
      { who: "r", text: "You're booked, Dana. Friday, one o'clock. I'll text you a confirmation and a reminder the day before.", start: 38.8, end: 46.8 },
      { who: "c", text: "Great, thank you!", start: 47.25, end: 49.8 },
    ],
  },
  hvac: {
    tab: "Heating and air",
    biz: "Coastline Heating and Air",
    caller: "Priya Nair",
    note: "Regular customer, 9:40 am",
    actions: [
      [1, "user", "Recognised Priya Nair", "AC tune-up with Marcus, tomorrow 11:00 am"],
      [3, "calendar", "Appointment moved", "Saturday 9:00 am with Marcus"],
      [5, "check", "Filter change added", "$25, 15 extra minutes"],
      [6, "chat", "Old spot reopened", "Tomorrow 11:00 am is free again"],
    ],
    src: "/demo-calls/hvac.wav",
    duration: 53.35,
    peaks: [0.17, 0.16, 0.14, 0.19, 0.11, 0.11, 0.08, 0.14, 0.13, 0.12, 0.08, 0.68, 0.38, 0.44, 0.49, 0.46, 0.36, 0.56, 0.35, 0.48, 0.08, 0.09, 0.08, 0.16, 0.19, 0.15, 0.08, 0.1, 0.15, 0.14, 0.16, 0.15, 0.08, 0.62, 0.29, 0.31, 0.44, 0.42, 0.29, 0.08, 0.08, 0.11, 0.16, 0.12, 0.11, 0.08, 0.08, 0.17, 0.16, 0.15, 0.1, 0.08, 0.35, 0.57, 0.11, 0.12, 0.23, 0.11, 0.08, 0.13, 0.09, 0.08, 0.09, 0.14, 0.08, 0.14, 0.08, 0.41, 0.48, 0.15],
    lines: [
      { who: "r", text: "Hi, you've reached Coastline Heating and Air. I'm Ringly, the AI receptionist. How can I help?", start: 0.0, end: 8.4 },
      { who: "c", text: "Hi, it's Priya. I've got an AC tune-up booked tomorrow, but I'm stuck at work. Can I move it?", start: 8.85, end: 15.25 },
      { who: "r", text: "Of course, Priya. I can see your tune-up with Marcus at eleven. He's free Thursday at two, or Saturday at nine.", start: 15.7, end: 24.95 },
      { who: "c", text: "Saturday, please. And how much is it to add a filter change?", start: 25.4, end: 30.05 },
      { who: "r", text: "A filter change with a tune-up is twenty five dollars, and it adds fifteen minutes. Shall I add it?", start: 30.5, end: 38.8 },
      { who: "c", text: "Yes, go ahead.", start: 39.25, end: 41.55 },
      { who: "r", text: "Done. Saturday at nine with Marcus, tune-up and filter change. Your old spot is open again for someone else.", start: 42.0, end: 50.65 },
      { who: "c", text: "Perfect, see you then.", start: 51.1, end: 53.35 },
    ],
  },
};

const ASK: [string, RegExp, string][] = [
  ["Show me last week's missed calls", /miss/i, "Six callers hung up before Ringly could help. All six got a text back, four replied and two of those booked."],
  ["Who is booked on Friday?", /book|friday|appoint|schedule/i, "Four people on Friday. Maria Lopez at 2:30 pm is new, and Ringly booked her from a call last night."],
  ["What are people asking about?", /ask|question|about|common/i, "Mostly prices, then parking, then weekend hours. Parking isn't on your website, so it's worth adding."],
];

const TODAY: [string, string, boolean?][] = [
  ["9:00 am", "Priya Nair", true],
  ["11:30 am", "Sam Ford"],
  ["1:15 pm", "Ken Ito", true],
  ["3:00 pm", "Dana Reyes"],
];

function clock(t: number) {
  return `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
}

function Icon({ name, className }: { name: string; className?: string }) {
  return (
    <svg className={className} aria-hidden="true">
      <use href={`#i-${name}`} />
    </svg>
  );
}

function Sprite() {
  return (
    <svg style={{ display: "none" }}>
      <symbol id="i-logo" viewBox="0 0 74 70"><rect x="0" y="26" width="11" height="19" rx="5.5" fill="#4f16c4" /><rect x="14" y="15" width="12" height="40" rx="6" fill="#8b5cf6" /><rect x="30" y="0" width="14" height="70" rx="7" fill="#4f16c4" /><rect x="48" y="15" width="12" height="40" rx="6" fill="#8b5cf6" /><rect x="63" y="26" width="11" height="19" rx="5.5" fill="#4f16c4" /></symbol>
      <symbol id="i-play" viewBox="0 0 24 24"><path d="M8 5.6v12.8a1 1 0 0 0 1.5.9l10.3-6.4a1 1 0 0 0 0-1.8L9.5 4.7A1 1 0 0 0 8 5.6z" /></symbol>
      <symbol id="i-pause" viewBox="0 0 24 24"><rect x="6" y="5" width="4.5" height="14" rx="1.5" /><rect x="13.5" y="5" width="4.5" height="14" rx="1.5" /></symbol>
      <symbol id="i-phone" viewBox="0 0 24 24"><path d="M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1.02z" /></symbol>
      <symbol id="i-chat" viewBox="0 0 24 24"><path d="M4 3h11a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H8l-4 3.5V13a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" /><path d="M19 8a2 2 0 0 1 3 1.7V16a2 2 0 0 1-2 2v3l-4-3h-4a2 2 0 0 1-2-2v-1h6a3 3 0 0 0 3-3z" /></symbol>
      <symbol id="i-calendar" viewBox="0 0 24 24"><path fillRule="evenodd" d="M8 2a1 1 0 0 1 1 1v1h6V3a1 1 0 1 1 2 0v1h2a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2V3a1 1 0 0 1 1-1zM5 10v9h14v-9zm3 5h3v3H8z" /></symbol>
      <symbol id="i-user" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4" /><path d="M4 20c0-4 3.6-6 8-6s8 2 8 6z" /></symbol>
      <symbol id="i-check" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" d="m5 12.5 4.5 4.5L19 7.5" /></symbol>
      <symbol id="i-alert" viewBox="0 0 24 24"><path fillRule="evenodd" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-1.2 5h2.4l-.3 6.5h-1.8zM12 15a1.3 1.3 0 1 1 0 2.6 1.3 1.3 0 0 1 0-2.6z" /></symbol>
      <symbol id="i-pin" viewBox="0 0 24 24"><path fillRule="evenodd" d="M12 2a7 7 0 0 1 7 7c0 5-7 13-7 13S5 14 5 9a7 7 0 0 1 7-7zm0 4.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z" /></symbol>
      <symbol id="i-home" viewBox="0 0 24 24"><path d="M12 3 3 10.5V20a1 1 0 0 0 1 1h5v-6h6v6h5a1 1 0 0 0 1-1v-9.5z" /></symbol>
      <symbol id="i-bell" viewBox="0 0 24 24"><path d="M12 2a6.5 6.5 0 0 0-6.5 6.5V14L3.5 17v1h17v-1l-2-3V8.5A6.5 6.5 0 0 0 12 2zm-2.5 17.5a2.5 2.5 0 0 0 5 0z" /></symbol>
      <symbol id="i-bolt" viewBox="0 0 24 24"><path d="M14 2 4 14h6l-1 8L20 9.5h-7z" /></symbol>
      <symbol id="i-spark" viewBox="0 0 24 24"><path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z" /></symbol>
      <symbol id="i-send" viewBox="0 0 24 24"><path d="M3 5.5 21 5l-8.5 15-2-7z" /></symbol>
      <symbol id="i-mail" viewBox="0 0 24 24"><path d="M4 5h16a2 2 0 0 1 2 1.5l-10 6-10-6A2 2 0 0 1 4 5zM2 9l10 6 10-6v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z" /></symbol>
      <symbol id="i-receptionist" viewBox="0 0 24 24"><path d="M12 2c.9 5.3 3.1 7.5 8 8-4.9.5-7.1 2.7-8 8-.9-5.3-3.1-7.5-8-8 4.9-.5 7.1-2.7 8-8z" /></symbol>
      <symbol id="i-book" viewBox="0 0 24 24"><path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H12v18H5.5A1.5 1.5 0 0 1 4 19.5z" /><path d="M12 3h6.5A1.5 1.5 0 0 1 20 4.5v15a1.5 1.5 0 0 1-1.5 1.5H12z" /></symbol>
      <symbol id="i-customers" viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.8" /><path d="M2 20c0-4 3-6 7-6s7 2 7 6z" /><path d="M15.5 4.3a3.8 3.8 0 0 1 0 7.4 6 6 0 0 0 0-7.4zM18 20c0-2.7-1-4.7-2.7-6 4 0 6.7 2 6.7 6z" /></symbol>
      <symbol id="i-puzzle" viewBox="0 0 24 24"><path d="M10 3h4v2.5a1.5 1.5 0 0 0 2.6 1A1.5 1.5 0 1 1 19 9.1a1.5 1.5 0 0 0 1 2.6H21v4h-2.5a1.5 1.5 0 0 0-1 2.6 1.5 1.5 0 1 1-2.6 1.1V21h-4v-2.5a1.5 1.5 0 0 0-2.6-1 1.5 1.5 0 1 1-1.1-2.6A1.5 1.5 0 0 0 5.5 13H3V9h2.5a1.5 1.5 0 0 0 1-2.6A1.5 1.5 0 1 1 9.1 5a1.5 1.5 0 0 0 .9-2z" /></symbol>
      <symbol id="i-chart" viewBox="0 0 24 24"><path d="M4 20V4h2v14h14v2z" /><path d="M7 18v-6h2v6zM11 18V8h2v10zM15 18v-4h2v4z" /></symbol>
      <symbol id="i-card" viewBox="0 0 24 24"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h15A1.5 1.5 0 0 1 21 6.5V8H3zM3 10h18v7.5A1.5 1.5 0 0 1 19.5 19h-15A1.5 1.5 0 0 1 3 17.5z" /></symbol>
      <symbol id="i-gear" viewBox="0 0 24 24"><path d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM19.4 13a7.4 7.4 0 0 0 .1-1 7.4 7.4 0 0 0-.1-1l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-1.7-1l-.4-2.6h-4l-.4 2.6a7.6 7.6 0 0 0-1.7 1l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 1.7 1l.4 2.6h4l.4-2.6a7.6 7.6 0 0 0 1.7-1l2.4 1 2-3.4z" /></symbol>
      <symbol id="i-help" viewBox="0 0 24 24"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm.1 15.3h-1.8v-1.8h1.8zM13.5 11c-.6.6-1 1-1 2H10.9c0-1.3.6-2 1.4-2.8.7-.7 1.3-1.2 1.3-2.1 0-1-.8-1.6-1.9-1.6-1 0-1.8.5-2.1 1.5l-1.6-.7C9.1 5.8 10.4 5 12 5c1.9 0 3.4 1.2 3.4 3 0 1.3-.7 2-1.9 3z" /></symbol>
      <symbol id="i-person" viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.8" /><path d="M5 20c0-4 3-6 7-6s7 2 7 6z" /></symbol>
      <symbol id="i-clock" viewBox="0 0 24 24"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 10.6 4.2 2.4-1 1.7-5.2-3V6h2z" /></symbol>
    </svg>
  );
}

export default function Home() {
  const [menuOpen, setMenuOpen] = useState(false);

  // ---------- Hear a call ----------
  const [callId, setCallId] = useState<CallId>("plumbing");
  const call = CALLS[callId];
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const barsRef = useRef<HTMLDivElement | null>(null);
  const scriptRef = useRef<HTMLOListElement | null>(null);
  const timeRef = useRef<HTMLSpanElement | null>(null);
  const actionsRef = useRef<HTMLUListElement | null>(null);
  const waveRef = useRef<HTMLDivElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const startedRef = useRef(false);
  const shownLineRef = useRef(-1);

  function loadCall(id: CallId) {
    audioRef.current?.pause();
    setCallId(id);
    setStarted(false);
    startedRef.current = false;
    shownLineRef.current = -1;
  }

  function drawCall() {
    const audio = audioRef.current;
    if (!audio) return;
    const t = audio.currentTime || 0;
    const bars = barsRef.current?.children;
    if (bars) {
      const total = bars.length;
      for (let i = 0; i < total; i++) {
        bars[i].classList.toggle("on", startedRef.current && i / total < t / call.duration);
      }
    }
    if (timeRef.current) timeRef.current.textContent = `${clock(t)} / ${clock(call.duration)}`;
    if (waveRef.current) {
      waveRef.current.setAttribute("aria-valuenow", String(Math.round(t)));
      waveRef.current.setAttribute("aria-valuetext", clock(t));
    }
    if (!startedRef.current) return;
    const actionItems = actionsRef.current?.children;
    if (actionItems) {
      call.actions.forEach(([lineIdx], i) => {
        actionItems[i]?.classList.toggle("done", t >= call.lines[lineIdx].end - 0.3);
      });
    }
    let now = -1;
    call.lines.forEach((l, i) => {
      if (t >= l.start - 0.1) now = i;
    });
    if (now === shownLineRef.current) return;
    shownLineRef.current = now;
    const box = scriptRef.current;
    if (!box) return;
    [...box.children].forEach((li, i) => li.classList.toggle("now", i === now));
    if (now >= 0) {
      const el = box.children[now] as HTMLElement;
      box.scrollTo({ top: el.offsetTop - 80, behavior: "smooth" });
    }
  }

  function playFrom(t?: number) {
    const audio = audioRef.current;
    if (!audio) return;
    startedRef.current = true;
    setStarted(true);
    if (t !== undefined) audio.currentTime = t;
    audio.play().catch(() => {});
    drawCall();
  }

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    let raf = 0;
    const tick = () => {
      if (!audio.paused) drawCall();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onEnded = () => setPlaying(false);
    const onSeeked = () => drawCall();
    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("seeked", onSeeked);
    return () => {
      cancelAnimationFrame(raf);
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("pause", onPause);
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("seeked", onSeeked);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [callId]);

  useEffect(() => {
    drawCall();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [callId]);

  function onWaveClick(e: React.MouseEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    playFrom(Math.max(0, (e.clientX - r.left) / r.width) * call.duration);
  }
  function onWaveKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const d = { ArrowRight: 5, ArrowLeft: -5 }[e.key];
    if (d && audioRef.current) {
      e.preventDefault();
      startedRef.current = true;
      setStarted(true);
      audioRef.current.currentTime = Math.min(call.duration, Math.max(0, audioRef.current.currentTime + d));
    }
  }

  // ---------- Missed-call calculator ----------
  const [missed, setMissed] = useState(8);
  const [wouldBook, setWouldBook] = useState(30);
  const [value, setValue] = useState(250);
  const lossYear = Math.round(missed * 52 * (wouldBook / 100) * value);

  // smooth-scroll for in-page anchors, matching the prototype's html{scroll-behavior:smooth}
  useEffect(() => {
    const prev = document.documentElement.style.scrollBehavior;
    document.documentElement.style.scrollBehavior = "smooth";
    return () => {
      document.documentElement.style.scrollBehavior = prev;
    };
  }, []);

  return (
    <div className="marketing">
      <Sprite />
      <a className="skip" href="#main">Skip to content</a>
      <header className="nav">
        <div className="wrap">
          <a className="brand" href="#top"><Icon name="logo" />Ringly</a>
          <button className="menu" aria-expanded={menuOpen} aria-controls="links" onClick={() => setMenuOpen((o) => !o)}>
            Menu
          </button>
          <nav id="links" className={menuOpen ? "open" : ""} onClick={() => setMenuOpen(false)}>
            <a href="#hear">Hear a call</a>
            <a href="#dashboard">Dashboard</a>
            <a href="#setup">Setup</a>
            <a href="#pricing">Pricing</a>
            <a href="#faq">Questions</a>
            <Link className="btn small" href="/login">Sign in</Link>
          </nav>
        </div>
      </header>

      <main id="main">
        {/* HERO + CALL PLAYER */}
        <section className="hero" id="top">
          <div className="wrap">
            <div className="intro">
              <h1>Your phone gets answered, even when you can&rsquo;t</h1>
              <div>
                <p className="lead">Ringly is an AI receptionist for local businesses. It picks up day and night, books straight into your calendar and tells you what happened.</p>
                <div className="row">
                  <Link className="btn" href="/login">Sign in</Link>
                  <a className="btn ghost" href="#pricing">See pricing</a>
                </div>
              </div>
            </div>

            <div className="player" id="hear">
              <div className="call">
                <div className="callhead">
                  <h2>Hear Ringly take a call</h2>
                  <div className="tabs" role="group" aria-label="Choose a call">
                    {(Object.keys(CALLS) as CallId[]).map((id) => (
                      <button key={id} aria-pressed={id === callId} onClick={() => loadCall(id)}>
                        {CALLS[id].tab}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="deck">
                  <button
                    className="playbtn"
                    aria-label={playing ? "Pause call" : "Play call"}
                    onClick={() => (audioRef.current?.paused ? playFrom() : audioRef.current?.pause())}
                  >
                    <Icon name={playing ? "pause" : "play"} />
                  </button>
                  <div
                    className="wave"
                    ref={waveRef}
                    role="slider"
                    tabIndex={0}
                    aria-label="Position in call"
                    aria-valuemin={0}
                    aria-valuemax={Math.round(call.duration)}
                    aria-valuenow={0}
                    onClick={onWaveClick}
                    onKeyDown={onWaveKeyDown}
                  >
                    <div ref={barsRef} style={{ display: "flex", width: "100%", height: "100%", gap: "inherit", alignItems: "center" }}>
                      {call.peaks.map((p, i) => (
                        <i key={i} style={{ height: `${p * 100}%` }} />
                      ))}
                    </div>
                  </div>
                  <span className="time" ref={timeRef} />
                </div>
                <ol className="script" ref={scriptRef} tabIndex={0} aria-label="Call transcript">
                  {call.lines.map((l, i) => (
                    <li key={i} className={l.who}>
                      <button onClick={() => playFrom(l.start)}>
                        <span>{l.who === "r" ? "Ringly" : "Caller"}</span>
                        {l.text}
                      </button>
                    </li>
                  ))}
                </ol>
                <audio ref={audioRef} src={call.src} preload="metadata">
                  <track kind="captions" />
                </audio>
              </div>
              <aside className="did">
                <div className="caller">
                  <span className="avatar">{call.caller.split(" ").map((w) => w[0]).join("")}</span>
                  <div>
                    <b>{call.caller}</b>
                    <span>{call.note}</span>
                  </div>
                </div>
                <h3><Icon name="bolt" />What Ringly does</h3>
                <ul className={started ? "live" : ""} ref={actionsRef}>
                  {call.actions.map(([, ic, t, d], i) => (
                    <li key={i}>
                      <i><Icon name={ic} /></i>
                      <div>
                        <b>{t}</b>
                        <span>{d}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              </aside>
            </div>
            <p className="fine">Demo calls with made-up businesses. Both voices are computer generated.</p>
          </div>
        </section>

        {/* MISSED CALL CALCULATOR */}
        <section className="loss">
          <div className="wrap">
            <div>
              <h2>What do missed calls cost you?</h2>
              <p>Most people who reach voicemail ring the next business on the list. Put in your own numbers.</p>
              <label>
                Missed calls a week<output>{missed}</output>
                <input type="range" min={1} max={40} value={missed} onChange={(e) => setMissed(+e.target.value)} />
              </label>
              <label>
                How many would have booked<output>{wouldBook}%</output>
                <input type="range" min={5} max={90} step={5} value={wouldBook} onChange={(e) => setWouldBook(+e.target.value)} />
              </label>
              <label>
                What a booking is worth<output>${value.toLocaleString("en")}</output>
                <input type="range" min={50} max={2000} step={50} value={value} onChange={(e) => setValue(+e.target.value)} />
              </label>
            </div>
            <div className="sum">
              <strong>${lossYear.toLocaleString("en")}</strong>
              <span>in missed bookings a year</span>
              <p>{missed} calls &times; 52 weeks &times; {wouldBook}% &times; ${value.toLocaleString("en")}. An estimate from the numbers you entered.</p>
            </div>
          </div>
        </section>

        {/* LIVE DASHBOARD */}
        <section className="dash" id="dashboard">
          <div className="wrap">
            <div className="head">
              <h2>Then see it all in one place</h2>
              <p>Calls, texts and emails land in the same dashboard, with everything Ringly did laid out for you.</p>
            </div>
            <div className="app" aria-hidden="true">
              <div className="side">
                <svg className="applogo"><use href="#i-logo" /></svg>
                <div id="appNav">
                  <span aria-current="true"><Icon name="home" />Overview</span>
                  <span><Icon name="receptionist" />AI Receptionist</span>
                  <span><Icon name="book" />Business knowledge</span>
                  <span><Icon name="chat" />Conversations<em>2</em></span>
                  <span><Icon name="customers" />Contacts</span>
                  <span><Icon name="calendar" />Schedule</span>
                  <span><Icon name="puzzle" />Integrations</span>
                  <span><Icon name="chart" />Analytics and reports</span>
                  <span><Icon name="bell" />Notifications<em>2</em></span>
                  <span><Icon name="card" />Billing and subscription</span>
                  <span><Icon name="gear" />Settings</span>
                  <span><Icon name="help" />Help and support</span>
                </div>
                <div className="me"><span className="avatar">JD</span><div><b>John Doe</b><span>Business Owner</span></div></div>
              </div>
              <div className="screen">
                <div className="top"><h3>Good morning, John</h3><span className="status">AI receptionist is live</span></div>
                <div className="ask">
                  <Icon name="spark" />
                  <input aria-label="Ask Ringly" placeholder="Ask Ringly anything" readOnly tabIndex={-1} />
                  <span className="btnlike"><Icon name="send" /></span>
                </div>
                <div className="hints">
                  {ASK.map((a, i) => (
                    <span key={i}>{a[0]}</span>
                  ))}
                </div>
                <div className="kpis">
                  {[["chat", "Conversations handled", "248", "Up 18% this week"], ["person", "Answered by AI alone", "86%", "Up 4%"], ["calendar", "Appointments booked", "37", "9 more this week"], ["clock", "Median reply time", "6 sec", "Was 2 hours"]].map(([ic, a, b, c]) => (
                    <div className="card kpi" key={a}>
                      <span className="ico"><Icon name={ic} /></span>
                      <div>{a}<strong>{b}</strong><span>{c}</span></div>
                    </div>
                  ))}
                </div>
                <div className="three">
                  <div className="card">
                    <h4>Needs your attention</h4>
                    <div className="need"><span>Tom Becker asked about a double charge</span><span className="mini p">Reply</span></div>
                    <div className="need"><span>2 new leads waiting for a callback</span><span className="mini">Call back</span></div>
                    <div className="need"><span>Review requests are switched off</span><span className="mini">Turn on</span></div>
                  </div>
                  <div className="card">
                    <h4>Today&apos;s appointments</h4>
                    <div className="agenda">
                      {TODAY.map(([t, n, ai], i) => (
                        <div className="split" key={i}>
                          <span>{t}</span>
                          <span>{n}</span>
                          {ai ? <em className="bychip">By Ringly</em> : <span />}
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="card">
                    <h4>Live activity</h4>
                    <ul className="act">
                      <li>AI booked Maria Lopez for Friday 2:30 pm</li>
                      <li>Missed call text-back sent to +1 555 014 2290</li>
                      <li>AI answered an email from Aisha Khan</li>
                      <li>Reminder sent to Ken Ito</li>
                    </ul>
                  </div>
                </div>
              </div>
            </div>
            <p className="fine">Sample data, for illustration only.</p>
          </div>
        </section>

        {/* DEMO CALL */}
        {/* CALL TYPES */}
        <section className="kinds">
          <div className="wrap">
            <h2>It knows which calls can wait</h2>
            <dl>
              <div><dt><Icon name="user" />Someone new</dt><dd>Asks what they need, checks you cover it and offers times that are really free.</dd></div>
              <div><dt><Icon name="calendar" />A regular</dt><dd>Recognises the number, sees what&rsquo;s booked, and moves or cancels it on the spot.</dd></div>
              <div><dt><Icon name="alert" />An emergency</dt><dd>Puts the caller through to whoever is on call, with a summary already on their phone.</dd></div>
              <div><dt><Icon name="chat" />A question it can&rsquo;t answer</dt><dd>Says so, takes a message and sends it to you. It doesn&rsquo;t guess.</dd></div>
              <div><dt><Icon name="phone" />A caller who hangs up</dt><dd>Gets a text within seconds, so the conversation carries on there.</dd></div>
            </dl>
          </div>
        </section>

        {/* SETUP */}
        <section className="setup" id="setup">
          <div className="wrap">
            <h2>Set up over a coffee</h2>
            <ol>
              <li><h3>Share your website</h3><p>Ringly reads your services, prices and hours. You correct anything it got wrong.</p></li>
              <li><h3>Connect your calendar</h3><p>It only offers times that are free, so nothing gets booked twice.</p></li>
              <li><h3>Forward your number</h3><p>Keep the number you have. Send every call, or only the ones you miss.</p></li>
            </ol>
            <div className="works"><h3>Works with</h3><p>Google Calendar, Outlook, HubSpot, Square, Calendly, Jobber, Slack and Zapier</p></div>
          </div>
        </section>

        {/* COMPARISON */}
        <section className="compare">
          <div className="wrap">
            <h2>Ringly next to the other ways to answer a phone</h2>
            <div className="scroll" tabIndex={0} role="region" aria-label="Comparison table">
              <table>
                <thead>
                  <tr>
                    <td />
                    <th scope="col">Ringly</th>
                    <th scope="col">Voicemail</th>
                    <th scope="col">Answering service</th>
                    <th scope="col">Front desk hire</th>
                  </tr>
                </thead>
                <tbody>
                  <tr><th scope="row">Nights and weekends</th><td>Always</td><td>Records a message</td><td>Often costs extra</td><td>Rostered hours</td></tr>
                  <tr><th scope="row">Books appointments</th><td>During the call</td><td>No</td><td>Some do</td><td>Yes</td></tr>
                  <tr><th scope="row">Two calls at once</th><td>Answers both</td><td>Records both</td><td>May queue</td><td>One at a time</td></tr>
                  <tr><th scope="row">Texts and emails too</th><td>Yes</td><td>No</td><td>Rarely</td><td>Yes</td></tr>
                  <tr><th scope="row">Greets people in person</th><td>No</td><td>No</td><td>No</td><td>Yes</td></tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* PRICING */}
        <section className="pricing" id="pricing">
          <div className="wrap">
            <div className="head">
              <h2>Pricing</h2>
              <p>Start free. Upgrade any time — no trial periods, no surprises.</p>
            </div>
            <div className="plans">
              {PLANS.map((p) => (
                <article key={p.id} className={p.best ? "best" : ""}>
                  <h3>{p.name}</h3>
                  <p>{p.blurb}</p>
                  <div className="price">
                    {p.monthlyPrice === null ? (
                      "Custom"
                    ) : p.monthlyPrice === 0 ? (
                      "Free"
                    ) : (
                      <>
                        ${p.monthlyPrice}
                        <small> a month</small>
                      </>
                    )}
                  </div>
                  <ul>
                    {p.features.map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                  </ul>
                  <Link
                    className={`btn${p.best ? "" : " ghost"}`}
                    href={p.id === "custom" ? "/contact-sales" : `/signup?plan=${p.id}`}
                  >
                    {p.id === "custom" ? "Talk to sales" : "Select plan"}
                  </Link>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section className="faq" id="faq">
          <div className="wrap">
            <h2>Questions owners ask</h2>
            <div>
              <details open>
                <summary>Will callers know it&rsquo;s an AI?</summary>
                <p>Yes. Ringly says it&rsquo;s an AI receptionist when it picks up. You can change the rest of the greeting.</p>
              </details>
              <details>
                <summary>Do I need a new phone number?</summary>
                <p>No. You forward your current number to Ringly. Turn forwarding off and calls come straight back to you.</p>
              </details>
              <details>
                <summary>What if it doesn&rsquo;t know the answer?</summary>
                <p>It tells the caller it will check, takes their details and flags the question in your dashboard. Once you answer, it knows for next time.</p>
              </details>
              <details>
                <summary>Can a caller reach a person?</summary>
                <p>Yes. They can ask at any point. Ringly puts them through, or takes a message if nobody is free.</p>
              </details>
              <details>
                <summary>Are calls recorded?</summary>
                <p>You choose. With recording on, callers are told at the start, and you decide how long recordings are kept.</p>
              </details>
            </div>
          </div>
        </section>

        <section className="close">
          <div className="wrap">
            <svg><use href="#i-logo" /></svg>
            <h2>Let the next call answer itself</h2>
            <Link className="btn white" href="/login">Sign in</Link>
          </div>
        </section>
      </main>

      <footer>
        <div className="wrap">
          <a className="brand" href="#top"><Icon name="logo" />Ringly</a>
          <nav aria-label="Footer">
            <a href="#hear">Hear a call</a>
            <a href="#dashboard">Dashboard</a>
            <a href="#pricing">Pricing</a>
            <a href="#faq">Questions</a>
            <a href="/privacy">Privacy Policy</a>
            <a href="/terms">Terms &amp; Conditions</a>
            <a href="/sms-consent">SMS Consent</a>
          </nav>
        </div>
        <div className="wrap">
          <p>ABN 23 645 401 292 — Oscar Howard Mumford</p>
        </div>
      </footer>
    </div>
  );
}
