import { fetchPage } from "../../../lib/public-pages";
import { momentCard, type MomentFormat } from "../../../lib/og";
import type { Moment } from "../../../lib/moment";

/** The picture of a shared moment: ?format=status (9:16) or square. */
export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const asked = new URL(request.url).searchParams.get("format");
  const format: MomentFormat = asked === "square" ? "square" : asked === "preview" ? "preview" : "status";
  const moment = /^[A-Za-z0-9]{6,16}$/.test(code) ? await fetchPage<Moment>(`/pages/moment/${code}`) : null;
  if (!moment) return new Response("Not found", { status: 404 });
  const image = await momentCard(moment, format);
  image.headers.set("Cache-Control", "public, max-age=300");
  if (new URL(request.url).searchParams.get("download")) {
    image.headers.set("Content-Disposition", `attachment; filename="nowrj-${format}.png"`);
  }
  return image;
}
