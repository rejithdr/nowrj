"use client";

import Link from "next/link";
import { Heart, Radio } from "lucide-react";
import { useFollows } from "./follows";

type Row = {
  id: string;
  startsAt: string;
  live: boolean;
  programme: { id?: string; name: string; slug: string };
  hosts: { id: string; name: string }[];
  station: { name: string } | null;
};

const TZ = "Asia/Kolkata";
const when = (iso: string) => {
  const d = new Date(iso);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: TZ });
  const day = d.toLocaleDateString("en-CA", { timeZone: TZ });
  const time = d.toLocaleTimeString("en-IN", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
  return day === today ? time : `${d.toLocaleDateString("en-IN", { timeZone: TZ, weekday: "short" })} ${time}`;
};

/** "Following": live and coming shows of the programmes and RJs this listener follows, at the top of the home page. */
export default function FollowingRow({ shows }: { shows: Row[] }) {
  const follows = useFollows();
  if (!follows?.signedIn) return null;
  const mine = shows
    .filter((s) => (s.programme.id && follows.programmeIds.has(s.programme.id)) || s.hosts.some((h) => follows.rjIds.has(h.id)))
    .slice(0, 6);
  if (!mine.length) return null;
  return (
    <section aria-labelledby="following" className="mb-7 rounded-2xl border border-orange-200 bg-orange-50 p-4">
      <h2 id="following" className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-orange-800">
        <Heart size={14} className="fill-current" aria-hidden="true" /> Following
      </h2>
      <ul className="mt-2 divide-y divide-orange-100">
        {mine.map((s) => (
          <li key={s.id}>
            <Link href={`/programme/${s.programme.slug}#shows`} className="flex min-h-12 items-center justify-between gap-3 py-2 hover:text-orange-800">
              <span className="min-w-0">
                <span className="block truncate font-semibold text-zinc-900">{s.programme.name}</span>
                <span className="block truncate text-xs text-zinc-600">
                  {[s.hosts.map((h) => h.name).join(", "), s.station?.name].filter(Boolean).join(" · ")}
                </span>
              </span>
              {s.live ? (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-red-600 px-2.5 py-1 text-xs font-bold text-white">
                  <Radio size={12} aria-hidden="true" /> LIVE
                </span>
              ) : (
                <span className="shrink-0 text-sm font-semibold text-zinc-700">{when(s.startsAt)}</span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
