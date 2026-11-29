"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Check, Copy, Download, Image as ImageIcon, LoaderCircle, Share2 } from "lucide-react";
import { api } from "./ui";
import { copyText } from "./copy";
import { pulse } from "./pulse";

const noop = () => () => {};
/** Phones that can share a picture file (Android Chrome, iPhone Safari). */
function canShareFiles() {
  try {
    if (typeof navigator.canShare !== "function") return false;
    return navigator.canShare({ files: [new File([new Uint8Array(1)], "x.png", { type: "image/png" })] });
  } catch {
    return false;
  }
}

/**
 * Share one of the listener's own moments: a picture for WhatsApp Status or
 * Instagram Stories (through the phone's share sheet), or a link that shows a
 * picture card in WhatsApp and Facebook. The link lands on /m/<code>, where
 * friends can dedicate one back.
 */
export default function MomentShare({
  requestId,
  text,
  programmeId,
  label = "Share",
}: {
  requestId: string;
  /** The message that goes with the picture or link. */
  text: string;
  programmeId?: string;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const files = useSyncExternalStore(noop, canShareFiles, () => false);
  const canNative = useSyncExternalStore(noop, () => typeof navigator.share === "function", () => false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const link = (c: string) => `${window.location.origin}/m/${c}?via=share`;
  const counted = () => pulse("share", { programmeId });

  /** Opening the menu makes the link and, on phones, gets the picture ready, so sharing is instant. */
  async function toggle() {
    if (open) {
      setOpen(false);
      return;
    }
    setOpen(true);
    setError("");
    try {
      let c = code;
      if (!c) {
        c = (await api<{ code: string }>(`/me/activity/${requestId}/share`, { method: "POST" })).code;
        setCode(c);
      }
      if (files && !file) {
        const res = await fetch(`/m/${c}/card?format=status`);
        if (res.ok) setFile(new File([await res.blob()], "nowrj-on-air.png", { type: "image/png" }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not make the link.");
    }
  }

  async function sharePicture() {
    if (!file || !code) return;
    counted();
    try {
      await navigator.share({ files: [file], text: `${text} ${link(code)}` });
      setOpen(false);
    } catch {
      /* closed the share sheet */
    }
  }

  async function shareLink() {
    if (!code) return;
    counted();
    try {
      await navigator.share({ text, url: link(code) });
      setOpen(false);
    } catch {
      /* closed */
    }
  }

  function openApp(app: "whatsapp" | "facebook") {
    if (!code) return;
    counted();
    setOpen(false);
    const url = link(code);
    window.open(
      app === "whatsapp" ? `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}` : `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
      "_blank",
      "noopener,noreferrer",
    );
  }

  async function copy() {
    if (!code) return;
    counted();
    const url = link(code);
    if (await copyText(url)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } else {
      window.prompt("Copy this link:", url);
    }
  }

  const item = "flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm font-semibold text-zinc-800 hover:bg-orange-50 disabled:opacity-50";
  const dot = (bg: string, child: React.ReactNode) => (
    <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ${bg}`} aria-hidden="true">{child}</span>
  );

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => void toggle()}
        className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-orange-600 px-4 text-sm font-semibold text-white hover:bg-orange-700"
      >
        <Share2 size={15} aria-hidden="true" /> {label}
      </button>
      {open ? (
        <div role="menu" aria-label="Share" className="absolute left-0 z-20 mt-2 w-64 rounded-xl border border-zinc-200 bg-white p-1.5 shadow-lg">
          {error ? <p className="px-3 py-2 text-sm text-red-700">{error}</p> : null}
          {!code && !error ? (
            <p className="flex items-center gap-2 px-3 py-2 text-sm text-zinc-600">
              <LoaderCircle size={14} className="animate-spin" aria-hidden="true" /> Making your card…
            </p>
          ) : null}
          {code ? (
            <>
              {files ? (
                <button type="button" role="menuitem" disabled={!file} onClick={() => void sharePicture()} className={item}>
                  {dot("bg-gradient-to-br from-fuchsia-500 to-orange-500", <ImageIcon size={13} />)}
                  {file ? "Picture for Status or Story" : "Getting the picture ready…"}
                </button>
              ) : null}
              <button type="button" role="menuitem" onClick={() => openApp("whatsapp")} className={item}>
                {dot("bg-[#25D366]", "W")} WhatsApp
              </button>
              <button type="button" role="menuitem" onClick={() => openApp("facebook")} className={item}>
                {dot("bg-[#1877F2]", "f")} Facebook
              </button>
              {canNative ? (
                <button type="button" role="menuitem" onClick={() => void shareLink()} className={item}>
                  {dot("bg-zinc-400", <Share2 size={13} />)} More…
                </button>
              ) : null}
              <button type="button" role="menuitem" onClick={() => void copy()} className={item}>
                {dot("bg-zinc-400", copied ? <Check size={13} /> : <Copy size={13} />)} {copied ? "Link copied" : "Copy link"}
              </button>
              <a role="menuitem" href={`/m/${code}/card?format=square&download=1`} onClick={counted} className={item}>
                {dot("bg-zinc-400", <Download size={13} />)} Save the picture
              </a>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
