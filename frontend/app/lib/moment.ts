/** A listener's shared moment, as GET /pages/moment/<code> returns it. */
export type Moment = {
  kind: "song" | "dedication" | "message" | "question";
  songTitle: string | null;
  artist: string | null;
  message: string | null;
  dedicatedTo: string | null;
  /** The name the listener agreed may be read on air ("A listener" if none). */
  from: string;
  state: "aired" | "going_on_air" | "picked" | "sent";
  show: { startsAt: string; endsAt: string; past: boolean };
  planned: { from: string; to: string } | null;
  airedAt: string | null;
  programme: { id: string; name: string; slug: string };
  station: { name: string; slug: string } | null;
  hosts: { name: string; slug: string; photoUrl: string | null }[];
};

const TZ = "Asia/Kolkata";
export const hm = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
/** "9:15–9:30 am", or "11:45 am–12:00 pm" across noon. */
export function hmRange(from: string | Date, to: string | Date) {
  const a = hm(new Date(from).toISOString());
  const b = hm(new Date(to).toISOString());
  const [aTime, aSuffix] = a.split(" ");
  return aSuffix && b.endsWith(aSuffix) ? `${aTime}–${b}` : `${a}–${b}`;
}
export const dayDate = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" });

/** "Dedication", "Song request"… */
export function kindWord(kind: Moment["kind"]) {
  return kind === "dedication" ? "dedication" : kind === "song" ? "song request" : kind === "question" ? "question" : "message";
}

/** The headline of a moment: who it's for, the song, or the message. */
export function momentTitle(m: Pick<Moment, "kind" | "songTitle" | "dedicatedTo" | "message">) {
  if (m.kind === "dedication") return `For ${m.dedicatedTo ?? "someone special"}`;
  if (m.kind === "song") return m.songTitle ?? "A song request";
  return `“${m.message ?? ""}”`;
}

/** The time line on a card: when it airs or aired. */
export function momentWhen(m: Pick<Moment, "state" | "show" | "planned" | "airedAt">) {
  if (m.state === "aired") return `Heard on air · ${dayDate(m.airedAt ?? m.show.startsAt)}`;
  if (m.state === "going_on_air") return "On air in a few minutes. Tune in now!";
  if (m.planned) return `On air about ${hm(m.planned.from)} · ${dayDate(m.planned.from)}`;
  return `${dayDate(m.show.startsAt)} · ${hm(m.show.startsAt)}`;
}

/** The label at the top of a card. */
export function momentKicker(m: Pick<Moment, "state" | "kind">) {
  if (m.state === "aired") return "I was on air";
  if (m.state === "going_on_air") return "On air soon";
  if (m.state === "picked") return "Tune in";
  return `My ${kindWord(m.kind)}`;
}

/** The message that goes with a share. */
export function momentShareText(m: Pick<Moment, "state" | "kind" | "programme" | "station" | "planned" | "show">) {
  const on = `${m.programme.name}${m.station ? ` on ${m.station.name}` : ""}`;
  const what = kindWord(m.kind);
  if (m.state === "aired") return `My ${what} was on air on ${on}! 🎙️`;
  if (m.state === "going_on_air") return `My ${what} is going on air on ${on} in a few minutes. Tune in! 📻`;
  if (m.planned) return `My ${what} will be on air on ${on} at about ${hm(m.planned.from)}, ${dayDate(m.planned.from)}. Tune in! 📻`;
  return `I sent a ${what} to ${on} for ${dayDate(m.show.startsAt)} ${hm(m.show.startsAt)}. Tune in! 📻`;
}
