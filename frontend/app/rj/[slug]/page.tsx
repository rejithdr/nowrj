import Link from "next/link";
import { Radio } from "lucide-react";
import FollowButton from "./FollowButton";
import ReportButton from "../../ReportButton";
import { Avatar, fetchPage, fetchShows, NotFound, PageFrame, ProgrammeRow, ShowsNow, type ProgrammeSummary } from "../../lib/public-pages";
import type { Metadata } from "next";
import ShareButton from "../../lib/share-button";
import InstagramIcon from "../../lib/instagram-icon";

export const instant = false;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const rj = await fetchPage<RjPage>(`/pages/rj/${encodeURIComponent(slug)}`);
  if (!rj) return { title: "RJ · NowRJ" };
  const description = `${rj.station ? `${rj.station.name}. ` : ""}${rj.programmes.length ? `${rj.programmes.map((p) => p.name).slice(0, 3).join(", ")}. ` : ""}Follow ${rj.name}, request songs and call the show on NowRJ.`;
  return { title: `${rj.name} · NowRJ`, description, openGraph: { title: rj.name, description, url: `/rj/${rj.slug}`, siteName: "NowRJ", type: "profile" } };
}

type RjPage = {
  instagram?: string | null;
  id: string;
  name: string;
  slug: string;
  photoUrl: string | null;
  station: { name: string; slug: string } | null;
  programmes: ProgrammeSummary[];
};

export default async function RjProfilePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const rj = await fetchPage<RjPage>(`/pages/rj/${encodeURIComponent(slug)}`);
  if (!rj) return <NotFound what="RJ profile" />;
  const shows = await fetchShows((show) => show.hosts.some((host) => host.id === rj.id));

  return (
    <PageFrame>
      <section className="mt-4 rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
          <Avatar name={rj.name} photoUrl={rj.photoUrl} size="lg" />
          <div className="min-w-0">
            <p className="text-sm font-semibold uppercase tracking-widest text-orange-600">Radio jockey</p>
            <h1 className="mt-1 text-3xl font-extrabold text-zinc-900">{/^rj\b/i.test(rj.name) ? rj.name : `RJ ${rj.name}`}</h1>
            {rj.station ? (
              <Link
                href={`/station/${rj.station.slug}`}
                className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full border border-orange-200 bg-orange-50 px-4 py-2 text-sm font-semibold text-orange-800 hover:bg-orange-100"
              >
                <Radio size={17} aria-hidden="true" />
                {rj.station.name}
              </Link>
            ) : null}
          </div>
        </div>
        <div className="mt-6 border-t border-zinc-100 pt-5">
          <FollowButton rjId={rj.id} />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {rj.instagram ? (
            <a href={`https://www.instagram.com/${rj.instagram}/`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-pink-200 bg-pink-50 px-4 text-sm font-semibold text-pink-800 hover:bg-pink-100">
              <InstagramIcon size={15} /> @{rj.instagram}
            </a>) : null}
            <ShareButton path={`/rj/${rj.slug}`} text={`Follow ${rj.name}${rj.station ? ` (${rj.station.name})` : ""} on NowRJ: see their shows, request songs and call in.`} />
            <ReportButton targetType="rj" targetId={rj.id} label="Report this RJ" />
          </div>
        </div>
      </section>

      <ShowsNow shows={shows} empty={`RJ ${rj.name} has no show in the next 24 hours. See the weekly schedule below.`} />

      <section className="mt-8 pb-8">
        <h2 className="text-xl font-bold text-zinc-900">Programmes</h2>
        {rj.programmes.length ? (
          <div className="mt-4 flex flex-col gap-3">
            {rj.programmes.map((programme) => <ProgrammeRow key={programme.id} programme={programme} />)}
          </div>
        ) : (
          <p className="mt-3 text-sm text-zinc-600">No programmes published yet.</p>
        )}
      </section>
    </PageFrame>
  );
}
