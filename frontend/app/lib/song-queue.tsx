"use client";

import { useCallback, useEffect, useState } from "react";
import { Flame, Heart, MessageCircle, MessageCircleQuestion, Music, Phone, ThumbsUp } from "lucide-react";
import { api, Notice } from "./ui";
import { wording, type InteractionType, type MessageKind } from "./interaction";
import PollManager from "./poll-manager";
import { hmRange } from "./moment";
import type { Poll } from "./poll-types";

type QueueRequest = {
  id: string;
  kind?: MessageKind;
  songTitle: string | null;
  artist: string | null;
  message: string | null;
  dedicatedTo?: string | null;
  status: string;
  listenerName: string;
  /** null: sent before listeners were asked. */
  okOnAir?: boolean | null;
  /** false the first time it appears in a queue. */
  seen?: boolean;
  createdAt: string;
  /** Picked at the review for a 15-minute part of the show (0 = the first). */
  plannedSlot?: number | null;
  goingOnAirAt?: string | null;
  goingOnAirIn?: number | null;
  /** Arrived after the RJ's review time. */
  late?: boolean;
  history?: History | null;
};

/** How often this listener has sent requests, tapped Call and asked for call backs at this station. */
type History = { requests30: number; requestsAll: number; callTaps30: number; callTapsAll: number; callBacks30: number; callBacksAll: number };

type CallBack = {
  id: string;
  listenerName: string;
  /** Only for those who can act on it. */
  phone: string | null;
  note: string | null;
  status: "new" | "called" | "no_answer" | "done";
  createdAt: string;
  history?: History | null;
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "This month: 5 requests · 3 call taps · In all: 23 requests · 9 call taps", or "First time". */
function HistoryLine({ h }: { h: History | null | undefined }) {
  if (!h) return null;
  const first = h.requestsAll <= 1 && h.callTapsAll === 0 && h.callBacksAll <= 1;
  if (first) return <span className="rounded-full bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-800">First time</span>;
  const part = (r: number, t: number, c: number) =>
    [plural(r, "request"), t ? plural(t, "call tap") : null, c ? plural(c, "call back") : null].filter(Boolean).join(", ");
  const regular = h.requests30 + h.callTaps30 + h.callBacks30 >= 5;
  return (
    <span className="text-xs text-zinc-500">
      {regular ? <span className="mr-1 rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-900">Regular</span> : null}
      Last 30 days: {part(h.requests30, h.callTaps30, h.callBacks30)} · In all: {part(h.requestsAll, h.callTapsAll, h.callBacksAll)}
    </span>
  );
}

const CALL_BACK_DONE = { called: "Called", no_answer: "No answer", done: "Done" } as const;
type Counts = { messages: number; readOnAir: number; senders: number; likes: number; fires: number; votes?: number; callTaps: number; total: number };
type QueueShow = {
  showId: string;
  programmeName: string;
  interactionType?: InteractionType;
  startsAt: string;
  endsAt: string;
  live: boolean;
  callBacks?: CallBack[];
  /** When the RJ reviews requests (null: no set time), and how many 15-minute parts the show has. */
  reviewAt?: string | null;
  slots?: number;
  counts?: Counts;
  polls?: Poll[];
  requests: QueueRequest[];
};

const clock = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false });
const hm = (d: Date) => d.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });
const SLOT_MS = 15 * 60 * 1000;
/** The start and end of one 15-minute part of a show. */
function slotTimes(show: { startsAt: string; endsAt: string }, slot: number) {
  const from = new Date(new Date(show.startsAt).getTime() + slot * SLOT_MS);
  const to = new Date(Math.min(from.getTime() + SLOT_MS, new Date(show.endsAt).getTime()));
  return { from, to };
}

const KIND: Record<MessageKind, { label: string; Icon: typeof Music; done: string }> = {
  song: { label: "Song", Icon: Music, done: "Played" },
  dedication: { label: "Dedication", Icon: Heart, done: "Read on air" },
  message: { label: "Message", Icon: MessageCircle, done: "Read on air" },
  question: { label: "Question", Icon: MessageCircleQuestion, done: "Answered on air" },
};

/**
 * Song requests, dedications, messages and questions for live and upcoming
 * shows, with each show's interaction count; refreshes every 30 seconds.
 * Opening the queue tells listeners their messages were seen. At the RJ's
 * review time they pick what they will read and roughly when; during the
 * show "Going on air soon" tells the listener to tune in. The RJ
 * dashboard uses the RJ's queue; the station dashboard passes the station's
 * queue as `path`.
 */
/** readOnly: station staff whose designation only lets them view programmes. */
export default function SongQueue({ path = "/shows/song-requests/rj", readOnly = false }: { path?: string; readOnly?: boolean }) {
  const [shows, setShows] = useState<QueueShow[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setShows(await api<QueueShow[]>(path));
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the message queue.");
    }
  }, [path]);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 30_000);
    return () => clearInterval(timer);
  }, [load]);

  async function send(id: string, path: string, body: object, failText: string) {
    setBusy(id);
    try {
      await api(`/shows/song-requests/${id}/${path}`, { method: "PATCH", body: JSON.stringify(body) });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : failText);
    } finally {
      setBusy(null);
    }
  }
  async function markCallBack(id: string, status: "called" | "no_answer" | "done" | "new") {
    setBusy(id);
    try {
      await api(`/shows/call-backs/${id}`, { method: "PATCH", body: JSON.stringify({ status }) });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the call back.");
    } finally {
      setBusy(null);
    }
  }
  const pick = (id: string, slot: number | null) => send(id, "pick", { slot }, "Could not plan it.");
  const soon = (id: string, minutes: number | null) => send(id, "on-air-soon", { minutes }, "Could not tell the listener.");

  async function mark(id: string, status: "played" | "skipped" | "new") {
    setBusy(id);
    try {
      await api(`/shows/song-requests/${id}`, { method: "PATCH", body: JSON.stringify({ status }) });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the message.");
    } finally {
      setBusy(null);
    }
  }

  if (error) return <Notice kind="error" text={error} />;
  if (!shows) return <p className="mt-3 text-sm text-zinc-500">Loading…</p>;
  if (shows.length === 0) {
    return <p className="mt-2 text-sm text-zinc-600">No shows live or coming up in the next 24 hours.</p>;
  }

  return (
    <div className="mt-3 space-y-5">
      {shows.map((show) => {
        const words = wording[show.interactionType ?? "song"];
        // Picked ones first, in the order they are planned.
        const waiting = show.requests
          .filter((r) => r.status === "new")
          .sort((a, b) => (a.plannedSlot ?? 99) - (b.plannedSlot ?? 99));
        const now = new Date();
        const started = new Date(show.startsAt) <= now;
        const signalOpen = new Date(show.startsAt).getTime() - 15 * 60 * 1000 <= now.getTime() && now < new Date(show.endsAt);
        const reviewAt = show.reviewAt ? new Date(show.reviewAt) : null;
        const reviewDue = reviewAt && reviewAt <= now && !started;
        const slotCount = show.slots ?? 1;
        const handled = show.requests.filter((r) => r.status !== "new");
        const c = show.counts;
        return (
          <div key={show.showId}>
            <h3 className="text-sm font-semibold text-zinc-900">
              {show.programmeName} · {clock(show.startsAt)}
              <span className="ml-2 rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-semibold text-zinc-700">{words.queue}</span>
              {show.live ? <span className="ml-2 text-xs font-bold uppercase text-red-700">Live</span> : null}
              <span className="ml-2 font-normal text-zinc-500">
                {waiting.length} waiting{handled.length ? `, ${handled.length} done` : ""}
              </span>
            </h3>
            {c ? (
              <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-600" aria-label="Interactions for this show">
                <strong className="text-zinc-900">{c.total} interactions</strong>
                <span className="inline-flex items-center gap-1"><MessageCircle size={12} aria-hidden="true" /> {c.messages} {c.messages === 1 ? "message" : "messages"} from {c.senders} {c.senders === 1 ? "listener" : "listeners"}</span>
                <span>{c.readOnAir} read on air</span>
                <span className="inline-flex items-center gap-1"><ThumbsUp size={12} aria-hidden="true" /> {c.likes}</span>
                <span className="inline-flex items-center gap-1"><Flame size={12} aria-hidden="true" /> {c.fires}</span>
                {c.votes !== undefined ? <span>{c.votes} poll {c.votes === 1 ? "vote" : "votes"}</span> : null}
                <span className="inline-flex items-center gap-1"><Phone size={12} aria-hidden="true" /> {c.callTaps} call taps</span>
              </p>
            ) : null}
            {!readOnly && !started && waiting.length ? (
              <p className={`mt-2 rounded-lg px-3 py-2 text-sm ${reviewDue ? "bg-orange-50 font-semibold text-orange-900" : "bg-zinc-50 text-zinc-700"}`}>
                {reviewAt
                  ? reviewDue
                    ? "Review time: pick the ones you'll read and choose roughly when. Listeners see it straight away."
                    : `Review at ${hm(reviewAt)}: pick the ones you'll read, so listeners know before the show.`
                  : "Pick the ones you'll read and choose roughly when. Listeners see it straight away."}
              </p>
            ) : null}
            {show.polls ? (
              <PollManager
                showId={show.showId}
                polls={show.polls}
                ended={new Date(show.endsAt) <= new Date()}
                readOnly={readOnly}
                onChange={load}
              />
            ) : null}
            {show.callBacks?.length ? (
              <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
                <p className="text-sm font-bold text-emerald-900">
                  Call-back requests ({show.callBacks.filter((c) => c.status === "new").length} waiting)
                </p>
                <ul className="mt-2 space-y-2">
                  {show.callBacks.map((c) => (
                    <li key={c.id} className="rounded-lg border border-emerald-100 bg-white p-3">
                      <p className="font-semibold text-zinc-900">{c.listenerName}</p>
                      <HistoryLine h={c.history} />
                      {c.note ? <p className="mt-1 text-sm text-zinc-700">“{c.note}”</p> : null}
                      {c.status === "new" ? (
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          {c.phone ? (
                            <a href={`tel:${c.phone}`} className="inline-flex min-h-9 items-center rounded-full bg-emerald-600 px-3 text-sm font-semibold text-white hover:bg-emerald-700">
                              Call {c.phone}
                            </a>
                          ) : (
                            <span className="text-sm text-zinc-500">Number shown to staff who can edit programmes</span>
                          )}
                          {readOnly
                            ? null
                            : (["called", "no_answer", "done"] as const).map((st) => (
                                <button
                                  key={st}
                                  type="button"
                                  disabled={busy === c.id}
                                  onClick={() => void markCallBack(c.id, st)}
                                  className="min-h-9 rounded-full border border-zinc-300 bg-white px-3 text-sm font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-60"
                                >
                                  {CALL_BACK_DONE[st]}
                                </button>
                              ))}
                        </div>
                      ) : (
                        <p className="mt-1 text-sm text-zinc-600">
                          {CALL_BACK_DONE[c.status]}
                          {readOnly ? null : (
                            <>
                              {" · "}
                              <button type="button" disabled={busy === c.id} onClick={() => void markCallBack(c.id, "new")} className="font-semibold hover:underline">
                                Undo
                              </button>
                            </>
                          )}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {show.requests.length === 0 ? (
              <p className="mt-1 text-sm text-zinc-500">No {words.items} yet.</p>
            ) : (
              <ul className="mt-2 divide-y divide-zinc-100 rounded-xl border border-zinc-200">
                {[...waiting, ...handled].map((r) => {
                  const kind = r.kind ?? "song";
                  const k = KIND[kind];
                  const done = r.status !== "new";
                  const title =
                    kind === "song" ? r.songTitle : kind === "dedication" ? `For ${r.dedicatedTo}` : `“${r.message}”`;
                  return (
                    <li key={r.id} className={`p-3 ${done ? "bg-zinc-50" : ""}`}>
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-zinc-500">
                          <k.Icon size={12} aria-hidden="true" /> {k.label}
                          {r.late ? <span className="rounded-full bg-amber-50 px-1.5 py-0.5 normal-case tracking-normal text-amber-800">After review</span> : null}
                          {r.seen === false ? <span className="rounded-full bg-orange-100 px-1.5 py-0.5 normal-case tracking-normal text-orange-800">New</span> : null}
                          {r.okOnAir === true ? (
                            <span className="rounded-full bg-emerald-50 px-1.5 py-0.5 normal-case tracking-normal text-emerald-800">OK to read on air</span>
                          ) : r.okOnAir === false ? (
                            <span className="rounded-full bg-zinc-200 px-1.5 py-0.5 normal-case tracking-normal text-zinc-700">Don&apos;t read on air</span>
                          ) : null}
                        </p>
                        <p className={`mt-0.5 font-semibold ${done ? "text-zinc-500 line-through decoration-zinc-300" : "text-zinc-900"}`}>
                          {title}
                          {kind === "song" && r.artist ? <span className="font-normal text-zinc-500"> · {r.artist}</span> : null}
                        </p>
                        {kind === "dedication" ? (
                          <p className="text-sm text-zinc-800">
                            “{r.message}”
                            {r.songTitle ? <span className="text-zinc-500"> · 🎵 {r.songTitle}{r.artist ? ` (${r.artist})` : ""}</span> : null}
                          </p>
                        ) : null}
                        <p className="text-sm text-zinc-600">
                          from {r.listenerName}
                          {kind === "song" && r.message ? <> · “{r.message}”</> : null}
                        </p>
                        <p className="mt-0.5"><HistoryLine h={r.history} /></p>
                      </div>
                      {readOnly ? (
                        <p className="mt-1 text-sm text-zinc-500">
                          {done
                            ? r.status === "played" ? k.done : "Skipped"
                            : r.plannedSlot != null
                              ? `Planned ${hmRange(slotTimes(show, r.plannedSlot).from, slotTimes(show, r.plannedSlot).to)}`
                              : null}
                        </p>
                      ) : done ? (
                        <button type="button" disabled={busy === r.id} onClick={() => void mark(r.id, "new")} className="mt-1 text-sm font-semibold text-zinc-600 hover:underline">
                          {r.status === "played" ? k.done : started ? "Skipped" : "Not today"} · Undo
                        </button>
                      ) : (
                        <div className="mt-2 space-y-2">
                          {r.okOnAir !== false ? (
                            r.plannedSlot != null ? (
                              <p className="flex flex-wrap items-center gap-2 text-sm">
                                <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-800">
                                  Planned {hmRange(slotTimes(show, r.plannedSlot).from, slotTimes(show, r.plannedSlot).to)}
                                </span>
                                <button type="button" disabled={busy === r.id} onClick={() => void pick(r.id, null)} className="font-semibold text-zinc-600 hover:underline">
                                  Change
                                </button>
                              </p>
                            ) : (
                              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Pick for">
                                <span className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Pick for</span>
                                {Array.from({ length: slotCount }, (_, slot) => (
                                  <button
                                    key={slot}
                                    type="button"
                                    disabled={busy === r.id || slotTimes(show, slot).to <= now}
                                    onClick={() => void pick(r.id, slot)}
                                    className="min-h-9 rounded-full border border-emerald-300 bg-white px-3 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-40"
                                  >
                                    {hm(slotTimes(show, slot).from)}
                                  </button>
                                ))}
                              </div>
                            )
                          ) : null}
                          {signalOpen && r.okOnAir !== false ? (
                            r.goingOnAirAt ? (
                              <p className="flex flex-wrap items-center gap-2 text-sm">
                                <span className="rounded-full bg-orange-50 px-2.5 py-1 font-semibold text-orange-800">
                                  Listener told: on air {r.goingOnAirIn ? `in about ${r.goingOnAirIn} min` : "now"}
                                </span>
                                <button type="button" disabled={busy === r.id} onClick={() => void soon(r.id, null)} className="font-semibold text-zinc-600 hover:underline">
                                  Undo
                                </button>
                              </p>
                            ) : (
                              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Going on air soon">
                                <span className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Going on air soon</span>
                                {[0, 5, 10].map((m) => (
                                  <button
                                    key={m}
                                    type="button"
                                    disabled={busy === r.id}
                                    onClick={() => void soon(r.id, m)}
                                    className="min-h-9 rounded-full border border-orange-300 bg-white px-3 text-sm font-semibold text-orange-800 hover:bg-orange-50 disabled:opacity-40"
                                  >
                                    {m ? `~${m} min` : "Now"}
                                  </button>
                                ))}
                              </div>
                            )
                          ) : null}
                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={busy === r.id || !started}
                              title={!started ? "Opens when the show starts" : undefined}
                              onClick={() => void mark(r.id, "played")}
                              className="min-h-9 rounded-full bg-emerald-600 px-3 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              {k.done}
                            </button>
                            <button type="button" disabled={busy === r.id} onClick={() => void mark(r.id, "skipped")} className="min-h-9 rounded-full border border-zinc-300 bg-white px-3 text-sm font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-60">
                              {started ? "Skip" : "Not today"}
                            </button>
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}
