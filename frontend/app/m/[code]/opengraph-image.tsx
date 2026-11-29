import { fetchPage } from "../../lib/public-pages";
import { momentCard, OG_SIZE, OG_TYPE, shareCard } from "../../lib/og";
import type { Moment } from "../../lib/moment";

export const size = OG_SIZE;
export const contentType = OG_TYPE;
export const alt = "A listener's moment on the radio";

export default async function Image({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const moment = /^[A-Za-z0-9]{6,16}$/.test(code) ? await fetchPage<Moment>(`/pages/moment/${code}`) : null;
  if (!moment) return shareCard({ kicker: "Live radio", title: "Your favourite RJs, live", lines: ["Follow your RJs and see who's on air now"] });
  return momentCard(moment, "preview");
}
