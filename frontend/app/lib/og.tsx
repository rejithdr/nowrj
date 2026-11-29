import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { API_URL, SERVER_API_URL } from "./config";
import type { Moment } from "./moment";
import { momentKicker, momentTitle, momentWhen } from "./moment";

/**
 * The picture shown when a NowRJ link is pasted into WhatsApp, Facebook or
 * anywhere else that shows link previews. 1200 × 630, the size they all use.
 */
export const OG_SIZE = { width: 1200, height: 630 };
export const OG_TYPE = "image/png";

const fontDir = join(process.cwd(), "app/lib/og-fonts");
let fonts: Promise<{ name: string; data: Buffer; weight: 400 | 800; style: "normal" }[]> | null = null;
export function loadFonts() {
  fonts ??= Promise.all([
    readFile(join(fontDir, "inter-latin-800-normal.woff")).then((data) => ({ name: "Inter", data, weight: 800 as const, style: "normal" as const })),
    readFile(join(fontDir, "inter-latin-400-normal.woff")).then((data) => ({ name: "Inter", data, weight: 400 as const, style: "normal" as const })),
    // Malayalam and Tamil names: the same bold face is used for every weight.
    readFile(join(fontDir, "noto-sans-malayalam-malayalam-700-normal.woff")).then((data) => ({ name: "Noto Malayalam", data, weight: 800 as const, style: "normal" as const })),
    readFile(join(fontDir, "noto-sans-malayalam-malayalam-700-normal.woff")).then((data) => ({ name: "Noto Malayalam", data, weight: 400 as const, style: "normal" as const })),
    readFile(join(fontDir, "noto-sans-tamil-tamil-700-normal.woff")).then((data) => ({ name: "Noto Tamil", data, weight: 800 as const, style: "normal" as const })),
    readFile(join(fontDir, "noto-sans-tamil-tamil-700-normal.woff")).then((data) => ({ name: "Noto Tamil", data, weight: 400 as const, style: "normal" as const })),
  ]).catch((e) => {
    fonts = null;
    throw e;
  });
  return fonts;
}

/**
 * The picture renderer draws letters in typed order, but in Malayalam and
 * Tamil some vowel signs (ெ ே ை, െ േ ൈ) are written before the consonant
 * they follow. Move them in front, and split the two-part vowels
 * (ொ ோ ௌ, ൊ ോ ൌ) into their front and back halves.
 */
const SPLIT: Record<string, string> = {
  "\u0BCA": "\u0BC6\u0BBE", "\u0BCB": "\u0BC7\u0BBE", "\u0BCC": "\u0BC6\u0BD7",
  "\u0D4A": "\u0D46\u0D3E", "\u0D4B": "\u0D47\u0D3E", "\u0D4C": "\u0D46\u0D57",
};
export function visualOrder(text: string) {
  const split = text.replace(/[\u0BCA-\u0BCC\u0D4A-\u0D4C]/g, (c) => SPLIT[c] ?? c);
  return split.replace(/([\u0B95-\u0BB9\u0D15-\u0D3A])([\u0BC6-\u0BC8\u0D46-\u0D48])/g, "$2$1");
}

/** Shortens text that would not fit, ending with an ellipsis. */
export function clip(text: string, max: number) {
  const t = visualOrder(text.trim().replace(/\s+/g, " "));
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

/** Fetches a photo as a data URL so a slow or missing image never breaks the card. */
export async function photoData(url: string | null | undefined): Promise<string | null> {
  if (!url) return null;
  // Photos are served by our own API: fetch them on this machine, not over the internet.
  const local = url.startsWith(API_URL) ? SERVER_API_URL + url.slice(API_URL.length) : url;
  if (!/^https?:\/\//.test(local)) return null;
  try {
    const res = await fetch(local, { signal: AbortSignal.timeout(2500) });
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !/^image\/(png|jpe?g|webp|gif)/.test(type)) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 3_000_000) return null;
    return `data:${type};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

export type CardInput = {
  /** Small label above the title: "Programme", "Radio jockey"… */
  kicker: string;
  title: string;
  /** One or two short lines under the title. */
  lines?: (string | null | undefined)[];
  /** Round photo (RJs) or a letter in a circle. */
  photoUrl?: string | null;
  initial?: string;
  /** The orange strip at the bottom. */
  call?: string;
};

export async function shareCard({ kicker, title, lines = [], photoUrl, initial, call = "Request songs, react live and call the show" }: CardInput) {
  const [loaded, photo] = await Promise.all([loadFonts(), photoData(photoUrl)]);
  const shown = lines.filter((l): l is string => Boolean(l && l.trim())).slice(0, 2);
  const name = clip(title, 70);
  const big = name.length > 34 ? 64 : 80;

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#fff7ed", fontFamily: "Inter, Noto Malayalam, Noto Tamil" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "44px 64px 0" }}>
          <div style={{ display: "flex", fontSize: 52, fontWeight: 800, letterSpacing: -1.5, color: "#18181b" }}>
            Now<span style={{ color: "#ea580c" }}>RJ</span>
          </div>
          <div style={{ display: "flex", fontSize: 26, fontWeight: 800, letterSpacing: 3, color: "#c2410c", background: "#ffedd5", padding: "10px 24px", borderRadius: 999, textTransform: "uppercase" }}>
            {kicker}
          </div>
        </div>

        <div style={{ display: "flex", flex: 1, alignItems: "center", padding: "0 64px", gap: 48 }}>
          {photo || initial ? (
            photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photo} width={240} height={240} alt="" style={{ borderRadius: 999, objectFit: "cover", border: "8px solid #ffffff" }} />
            ) : (
              <div style={{ display: "flex", width: 220, height: 220, borderRadius: 999, background: "#fed7aa", color: "#c2410c", fontSize: 120, fontWeight: 800, alignItems: "center", justifyContent: "center" }}>
                {initial}
              </div>
            )
          ) : null}
          <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", fontSize: big, fontWeight: 800, lineHeight: 1.08, letterSpacing: -1.5, color: "#18181b" }}>{name}</div>
            {shown.map((line, i) => (
              <div key={i} style={{ display: "flex", marginTop: i ? 10 : 22, fontSize: i ? 32 : 38, fontWeight: 400, color: i ? "#52525b" : "#3f3f46" }}>
                {clip(line, 60)}
              </div>
            ))}
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "#ea580c", color: "#ffffff", padding: "28px 64px", fontSize: 32 }}>
          <div style={{ display: "flex", fontWeight: 800 }}>{clip(call, 48)}</div>
          <div style={{ display: "flex", fontWeight: 400 }}>nowrj.com</div>
        </div>
      </div>
    ),
    { ...OG_SIZE, fonts: loaded },
  );
}


export const MOMENT_FORMATS = {
  status: { width: 1080, height: 1920 },
  square: { width: 1080, height: 1080 },
  preview: { width: 1200, height: 630 },
} as const;
export type MomentFormat = keyof typeof MOMENT_FORMATS;

/**
 * A listener's moment as a picture: 9:16 for WhatsApp Status and Instagram
 * Stories, square for chats and Facebook, and the link-preview size.
 */
export async function momentCard(m: Moment, format: MomentFormat) {
  const size = MOMENT_FORMATS[format];
  const host = m.hosts[0] ?? null;
  const [loaded, photo] = await Promise.all([loadFonts(), photoData(host?.photoUrl)]);
  // Type sizes per format: the tall Status picture is seen full-screen on a phone.
  const t = {
    status: { pad: 80, top: 96, word: 84, pill: 40, title: 150, titleLong: 118, body: 64, from: 56, gap: 44, photo: 210, prog: 58, sub: 46, boxPad: 44, strip: 48, stripPad: 60, boxBottom: 80 },
    square: { pad: 72, top: 64, word: 60, pill: 32, title: 92, titleLong: 76, body: 44, from: 38, gap: 36, photo: 150, prog: 44, sub: 34, boxPad: 32, strip: 38, stripPad: 40, boxBottom: 56 },
    preview: { pad: 56, top: 40, word: 48, pill: 26, title: 72, titleLong: 60, body: 34, from: 30, gap: 16, photo: 96, prog: 32, sub: 26, boxPad: 20, strip: 30, stripPad: 24, boxBottom: 28 },
  }[format];
  const title = clip(momentTitle(m), format === "preview" ? 60 : 80);
  const body =
    m.kind === "dedication" && m.message
      ? clip(`“${m.message}”`, format === "status" ? 140 : format === "preview" ? 90 : 120)
      : m.kind === "song" && m.artist
        ? clip(m.artist, 60)
        : null;
  const rj = m.hosts.length ? m.hosts.map((h) => h.name).join(", ") : null;

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#fff7ed", fontFamily: "Inter, Noto Malayalam, Noto Tamil" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: `${t.top}px ${t.pad}px 0` }}>
          <div style={{ display: "flex", fontSize: t.word, fontWeight: 800, letterSpacing: -1.5, color: "#18181b" }}>
            Now<span style={{ color: "#ea580c" }}>RJ</span>
          </div>
          <div style={{ display: "flex", fontSize: t.pill, fontWeight: 800, letterSpacing: 3, color: "#ffffff", background: m.state === "aired" ? "#16a34a" : "#ea580c", padding: `${Math.round(t.pill * 0.4)}px ${Math.round(t.pill * 0.9)}px`, borderRadius: 999, textTransform: "uppercase" }}>
            {momentKicker(m)}
          </div>
        </div>

        <div style={{ display: "flex", flex: 1, flexDirection: "column", justifyContent: "center", padding: `0 ${t.pad}px` }}>
          <div style={{ display: "flex", fontSize: title.length > 30 ? t.titleLong : t.title, fontWeight: 800, lineHeight: 1.05, letterSpacing: -2, color: "#18181b" }}>{title}</div>
          {body ? <div style={{ display: "flex", marginTop: t.gap, fontSize: t.body, lineHeight: 1.3, color: "#3f3f46" }}>{body}</div> : null}
          <div style={{ display: "flex", marginTop: t.gap, fontSize: t.from, fontWeight: 800, color: "#c2410c" }}>— {clip(m.from, 40)}</div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: t.boxPad, margin: `0 ${t.pad}px ${t.boxBottom}px`, padding: t.boxPad, background: "#ffffff", borderRadius: 36 }}>
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo} width={t.photo} height={t.photo} alt="" style={{ borderRadius: 999, objectFit: "cover" }} />
          ) : (
            <div style={{ display: "flex", width: t.photo, height: t.photo, borderRadius: 999, background: "#fed7aa", color: "#c2410c", fontSize: Math.round(t.photo / 2), fontWeight: 800, alignItems: "center", justifyContent: "center" }}>
              {(rj ?? m.programme.name).trim().charAt(0).toUpperCase()}
            </div>
          )}
          <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", fontSize: t.prog, fontWeight: 800, color: "#18181b" }}>{clip(m.programme.name, 40)}</div>
            <div style={{ display: "flex", marginTop: 6, fontSize: t.sub, color: "#52525b" }}>{clip([rj, m.station?.name].filter(Boolean).join(" · "), 48)}</div>
            <div style={{ display: "flex", marginTop: 6, fontSize: t.sub, fontWeight: 800, color: "#ea580c" }}>{clip(momentWhen(m), 52)}</div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "#ea580c", color: "#ffffff", padding: `${t.stripPad}px ${t.pad}px`, fontSize: t.strip }}>
          <div style={{ display: "flex", fontWeight: 800 }}>{m.state === "aired" ? "Send yours on NowRJ" : "Listen live and send yours"}</div>
          <div style={{ display: "flex", fontWeight: 400 }}>nowrj.com</div>
        </div>
      </div>
    ),
    { ...size, fonts: loaded },
  );
}
