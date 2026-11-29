import type { Metadata } from "next";
import Link from "next/link";
import { Heart, Radio } from "lucide-react";
import { fetchPage, NotFound, PageFrame } from "../../lib/public-pages";
import { kindWord, momentKicker, momentTitle, momentWhen, type Moment } from "../../lib/moment";
import CalendarButton from "../../lib/calendar-links";
import JoinButton from "./join-button";

export const instant = false;

async function load(code: string) {
  return /^[A-Za-z0-9]{6,16}$/.test(code) ? fetchPage<Moment>(`/pages/moment/${code}`) : null;
}

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const m = await load((await params).code);
  if (!m) return { title: "NowRJ" };
  const title = `${m.from}'s ${kindWord(m.kind)} on ${m.programme.name}`;
  const description = `${momentWhen(m)}${m.station ? ` on ${m.station.name}` : ""}. Listen live and send yours on NowRJ.`;
  return { title: `${title} · NowRJ`, description, openGraph: { title, description, siteName: "NowRJ", type: "website" }, robots: { index: false } };
}

/** A moment a listener shared: what they sent, when it airs, and a way in for friends. */
export default async function MomentPage({ params }: { params: Promise<{ code: string }> }) {
  const m = await load((await params).code);
  if (!m) return <NotFound what="This moment" />;
  const rj = m.hosts.map((h) => h.name).join(", ");
  const canDedicateBack = m.from !== "A listener";
  const backHref = `/programme/${m.programme.slug}${canDedicateBack ? `?dedicate=${encodeURIComponent(m.from)}` : ""}#shows`;

  return (
    <PageFrame>
      <article className="mt-4 overflow-hidden rounded-3xl border border-orange-200 bg-orange-50 shadow-sm">
        <div className="p-6 sm:p-8">
          <span className={`inline-flex rounded-full px-3 py-1 text-xs font-bold uppercase tracking-widest text-white ${m.state === "aired" ? "bg-emerald-600" : "bg-orange-600"}`}>
            {momentKicker(m)}
          </span>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-zinc-900 sm:text-4xl">{momentTitle(m)}</h1>
          {m.kind === "dedication" && m.message ? <p className="mt-3 text-lg leading-8 text-zinc-700">“{m.message}”</p> : null}
          {m.kind === "song" && m.artist ? <p className="mt-2 text-lg text-zinc-700">{m.artist}</p> : null}
          <p className="mt-3 font-bold text-orange-800">— {m.from}</p>
        </div>
        <div className="flex items-center gap-4 bg-white p-5 sm:px-8">
          <Radio size={22} className="shrink-0 text-orange-600" aria-hidden="true" />
          <div className="min-w-0">
            <Link href={`/programme/${m.programme.slug}`} className="font-bold text-zinc-900 hover:text-orange-700">{m.programme.name}</Link>
            <p className="text-sm text-zinc-600">{[rj, m.station?.name].filter(Boolean).join(" · ")}</p>
            <p className="text-sm font-semibold text-orange-700">{momentWhen(m)}</p>
          </div>
        </div>
      </article>

      <div className="mt-5 flex flex-wrap gap-2">
        <Link href={backHref} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-orange-600 px-5 font-semibold text-white hover:bg-orange-700">
          <Heart size={16} aria-hidden="true" /> {canDedicateBack ? `Dedicate one back to ${m.from}` : "Send your own dedication"}
        </Link>
        {!m.show.past ? <CalendarButton feedPath={`/calendar/programme/${m.programme.slug}.ics`} subscribe label="Remind me of this show" /> : null}
      </div>
      <div className="mt-6 rounded-2xl border border-zinc-200 bg-white p-5">
        <p className="font-bold text-zinc-900">New to NowRJ?</p>
        <p className="mt-1 text-sm text-zinc-600">See who&apos;s on air, request songs, send dedications and call the show, free.</p>
        <JoinButton />
      </div>
    </PageFrame>
  );
}
