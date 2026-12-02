"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Heart, LoaderCircle, MessageCircle, MessageCircleQuestion, Music, Radio, RotateCcw } from "lucide-react";
import AuthControls from "../AuthControls";
import { api, Card, isSignedIn, Notice, primaryButton, signInAndReturn } from "../lib/ui";
import { HelpLink } from "../lib/help";
import CalendarButton from "../lib/calendar-links";
import MomentShare from "../lib/moment-share";
import { dayDate, hm, hmRange, momentShareText, type Moment } from "../lib/moment";

type State = "sent" | "seen" | "picked" | "going_on_air" | "aired" | "not_picked";
type Item = {
  id: string;
  kind: Moment["kind"];
  songTitle: string | null;
  artist: string | null;
  message: string | null;
  dedicatedTo: string | null;
  okOnAir: boolean | null;
  state: State;
  show: { id: string; startsAt: string; endsAt: string; cancelled: boolean };
  programme: { id: string; name: string; slug: string };
  station: { name: string; slug: string } | null;
  hosts: string[];
  reviewAt: string | null;
  late: boolean;
  planned: { from: string; to: string } | null;
  goingOnAir: { at: string; inMinutes: number } | null;
  airedAt: string | null;
  shareable: boolean;
};

type CallBackItem = {
  id: string;
  status: "new" | "called" | "no_answer" | "done";
  note: string | null;
  startsAt: string;
  programmeName: string;
  programmeSlug: string;
  stationName: string | null;
  showEnded: boolean;
};

const CALL_BACK_TEXT = {
  new: "Call back requested. Keep your phone close during the show.",
  called: "The studio called you.",
  no_answer: "The studio tried to call but couldn't get through.",
  done: "Done. Thanks for taking part!",
} as const;

const ICON = { song: Music, dedication: Heart, message: MessageCircle, question: MessageCircleQuestion } as const;

function gcal(item: Item) {
  const fmt = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const from = item.planned?.from ?? item.show.startsAt;
  const to = item.planned?.to ?? item.show.endsAt;
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: item.planned ? `My ${item.kind === "song" ? "song request" : item.kind} on ${item.programme.name}` : `${item.programme.name}: listen for my ${item.kind}`,
    dates: `${fmt(from)}/${fmt(to)}`,
    details: `${item.station ? `${item.station.name}. ` : ""}${window.location.origin}/programme/${item.programme.slug}`,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function StatusLine({ item }: { item: Item }) {
  const rj = item.hosts[0] ?? "The RJ";
  const box = (tone: string, text: React.ReactNode) => <p className={`mt-3 rounded-xl px-3 py-2 text-sm font-semibold ${tone}`}>{text}</p>;
  switch (item.state) {
    case "aired":
      return box("bg-emerald-50 text-emerald-900", `You were on air! ${item.kind === "song" ? "Played" : "Read"} ${item.airedAt ? `at ${hm(item.airedAt)}, ${dayDate(item.airedAt)}` : ""}.`);
    case "going_on_air":
      return box(
        "bg-orange-100 text-orange-900",
        `Going on air ${item.goingOnAir?.inMinutes ? `in about ${item.goingOnAir.inMinutes} minutes` : "now"}. Tune in${item.station ? ` to ${item.station.name}` : ""}!`,
      );
    case "picked":
      return box("bg-emerald-50 text-emerald-900", `Picked! ${rj} plans to read it at about ${hmRange(item.planned!.from, item.planned!.to)}.`);
    case "not_picked":
      return box("bg-zinc-100 text-zinc-700", item.show.cancelled ? "This show was cancelled." : "Not picked this time.");
    default: {
      const seen = item.state === "seen" ? `Seen by ${rj}. ` : "Sent. ";
      if (item.okOnAir === false) return box("bg-zinc-50 text-zinc-700", `${seen}Just for the RJ, not to be read on air.`);
      if (item.late) return box("bg-amber-50 text-amber-900", `${seen}It arrived after ${rj}'s review, so it may be read if there's time.`);
      if (item.reviewAt && new Date(item.reviewAt) > new Date()) {
        return box("bg-zinc-50 text-zinc-700", `${seen}${rj} picks requests at ${hm(item.reviewAt)}. You'll see here if yours is picked.`);
      }
      return box("bg-zinc-50 text-zinc-700", `${seen}Waiting for ${rj}.`);
    }
  }
}

function ActivityCard({ item, onChange }: { item: Item; onChange: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const Icon = ICON[item.kind];
  const what = item.kind === "song" ? item.songTitle : item.kind === "dedication" ? `For ${item.dedicatedTo}` : `“${item.message}”`;
  const upcoming = item.state === "sent" || item.state === "seen" || item.state === "picked" || item.state === "going_on_air";
  const shareText = momentShareText({
    state: item.state === "aired" ? "aired" : item.state === "going_on_air" ? "going_on_air" : item.state === "picked" ? "picked" : "sent",
    kind: item.kind,
    programme: item.programme,
    station: item.station,
    planned: item.planned,
    show: { ...item.show, past: false },
  });

  async function again() {
    setBusy(true);
    setNote("");
    try {
      const sent = await api<{ startsAt: string }>(`/me/activity/${item.id}/again`, { method: "POST" });
      setNote(`Sent to the next show: ${dayDate(sent.startsAt)}, ${hm(sent.startsAt)}.`);
      await onChange();
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Could not send it again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className={`rounded-2xl border bg-white p-4 shadow-sm ${item.state === "going_on_air" ? "border-orange-300" : "border-zinc-200"}`}>
      <p className="flex flex-wrap items-center gap-x-2 text-xs font-semibold text-zinc-500">
        <Radio size={12} aria-hidden="true" />
        <Link href={`/programme/${item.programme.slug}`} className="text-zinc-700 hover:text-orange-700">{item.programme.name}</Link>
        {item.station ? <span>· {item.station.name}</span> : null}
        <span>· {dayDate(item.show.startsAt)}, {hm(item.show.startsAt)}</span>
      </p>
      <p className="mt-2 flex items-start gap-2 font-semibold text-zinc-900">
        <Icon size={16} className="mt-1 shrink-0 text-orange-600" aria-hidden="true" />
        <span className="min-w-0">
          {what}
          {item.kind === "song" && item.artist ? <span className="font-normal text-zinc-500"> · {item.artist}</span> : null}
        </span>
      </p>
      {item.kind === "dedication" && item.message ? <p className="ml-6 text-sm text-zinc-700">“{item.message}”</p> : null}
      <StatusLine item={item} />
      <div className="mt-3 flex flex-wrap gap-2">
        {upcoming ? (
          <CalendarButton feedPath={`/calendar/request/${item.id}.ics`} google={gcal(item)} label="Add to calendar" />
        ) : null}
        {item.shareable && item.state !== "not_picked" ? (
          <MomentShare
            requestId={item.id}
            programmeId={item.programme.id}
            text={shareText}
            label={item.state === "aired" ? "Share: I was on air" : item.state === "picked" || item.state === "going_on_air" ? "Tell friends to tune in" : "Share"}
          />
        ) : null}
        {item.state === "aired" ? (
          <Link href={`/programme/${item.programme.slug}#shows`} className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-zinc-300 bg-white px-4 text-sm font-semibold text-zinc-700 hover:bg-orange-50">
            <Heart size={15} aria-hidden="true" /> Send another
          </Link>
        ) : null}
        {item.state === "not_picked" ? (
          <button type="button" disabled={busy} onClick={() => void again()} className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-zinc-300 bg-white px-4 text-sm font-semibold text-zinc-700 hover:bg-orange-50 disabled:opacity-60">
            {busy ? <LoaderCircle size={15} className="animate-spin" aria-hidden="true" /> : <RotateCcw size={15} aria-hidden="true" />}
            Send it to the next show
          </button>
        ) : null}
      </div>
      {note ? <p className="mt-2 text-sm text-zinc-700" role="status">{note}</p> : null}
    </li>
  );
}

/**
 * My activity: everything the listener sent to shows, and where each one
 * stands — sent, picked for a time, going on air, on air, or not picked —
 * with calendar reminders and share cards.
 */
export default function ActivityPage() {
  const [signedIn, setSignedIn] = useState(true);
  const [items, setItems] = useState<Item[] | null>(null);
  const [callBacks, setCallBacks] = useState<CallBackItem[]>([]);
  const [error, setError] = useState("");
  const [now, setNow] = useState(0);

  const load = useCallback(async () => {
    try {
      const data = await api<{ items: Item[]; callBacks?: CallBackItem[] }>("/me/activity");
      setNow(Date.now());
      setItems(data.items);
      setCallBacks(data.callBacks ?? []);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your activity.");
    }
  }, []);

  useEffect(() => {
    let timer = 0;
    const start = window.setTimeout(async () => {
      if (!(await isSignedIn())) {
        setSignedIn(false);
        return;
      }
      await load();
      timer = window.setInterval(() => void load(), 60_000);
    }, 0);
    return () => {
      window.clearTimeout(start);
      window.clearInterval(timer);
    };
  }, [load]);

  const coming = (items ?? []).filter((i) => new Date(i.show.endsAt).getTime() > now && i.state !== "not_picked" && i.state !== "aired").reverse();
  const earlier = (items ?? []).filter((i) => !coming.includes(i));

  return (
    <main className="min-h-screen bg-zinc-50 px-4 py-6 sm:px-8">
      <div className="mx-auto max-w-2xl">
        <div className="flex items-center justify-between gap-3">
          <Link href="/" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-orange-700 hover:underline">
            <ArrowLeft size={16} aria-hidden="true" /> Back to NowRJ
          </Link>
          <AuthControls />
        </div>
        <div className="mt-4 flex items-start justify-between gap-3">
          <h1 className="text-2xl font-bold text-zinc-900">My activity</h1>
          <HelpLink role="listener" guide="activity" />
        </div>
        <p className="text-sm text-zinc-600">Your requests, dedications, messages and questions, and what happened to each one.</p>
        {!signedIn ? (
          <Card>
            <p className="text-zinc-700">Sign in to see your activity.</p>
            <button type="button" onClick={signInAndReturn} className={`${primaryButton} mt-4`}>Sign in with Google</button>
          </Card>
        ) : error ? (
          <Notice kind="error" text={error} />
        ) : !items ? (
          <p className="mt-6 text-zinc-600"><LoaderCircle className="mr-2 inline animate-spin" size={18} aria-hidden="true" />Loading…</p>
        ) : items.length === 0 && callBacks.length === 0 ? (
          <Card>
            <p className="text-zinc-700">Nothing yet. Tap &ldquo;Request or dedicate&rdquo; on a show to send your first one.</p>
            <Link href="/" className={`${primaryButton} mt-4`}>See what&apos;s on</Link>
          </Card>
        ) : (
          <>
            {callBacks.length ? (
              <section className="mt-6">
                <h2 className="text-sm font-bold uppercase tracking-wide text-zinc-500">Call backs</h2>
                <ul className="mt-2 space-y-3">
                  {callBacks.map((c) => (
                    <li key={c.id} className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm">
                      <p className="text-xs font-semibold text-zinc-500">
                        <Link href={`/programme/${c.programmeSlug}`} className="text-zinc-700 hover:text-orange-700">{c.programmeName}</Link>
                        {c.stationName ? ` · ${c.stationName}` : ""} · {dayDate(c.startsAt)}, {hm(c.startsAt)}
                      </p>
                      {c.note ? <p className="mt-1 text-zinc-900">“{c.note}”</p> : null}
                      <p className="mt-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-900">
                        {c.status === "new" && c.showEnded ? "The show has ended. The studio didn't get to call this time." : CALL_BACK_TEXT[c.status]}
                      </p>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            {coming.length ? (
              <section className="mt-6">
                <h2 className="text-sm font-bold uppercase tracking-wide text-zinc-500">Coming up</h2>
                <ul className="mt-2 space-y-3">{coming.map((i) => <ActivityCard key={i.id} item={i} onChange={load} />)}</ul>
              </section>
            ) : null}
            {earlier.length ? (
              <section className="mt-6">
                <h2 className="text-sm font-bold uppercase tracking-wide text-zinc-500">Earlier</h2>
                <ul className="mt-2 space-y-3">{earlier.map((i) => <ActivityCard key={i.id} item={i} onChange={load} />)}</ul>
              </section>
            ) : null}
          </>
        )}
      </div>
    </main>
  );
}
