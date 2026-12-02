"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Heart, Plus } from "lucide-react";
import InstagramIcon from "./instagram-icon";
import { setFollow, useFollows } from "./follows";
import { signInAndReturn } from "./ui";

type Host = { id: string; name: string; instagram?: string | null };

/**
 * "Follow" on a show card: follow the programme, its RJs, or both, and
 * open the RJ's or station's Instagram.
 */
export default function FollowMenu({
  programme,
  hosts,
  station,
}: {
  programme: { id?: string; name: string };
  hosts: Host[];
  station: { name: string; instagram?: string | null } | null;
}) {
  const follows = useFollows();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [alignRight, setAlignRight] = useState(false);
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

  const followsProgramme = Boolean(programme.id && follows?.programmeIds.has(programme.id));
  const followsAny = followsProgramme || hosts.some((h) => follows?.rjIds.has(h.id));

  async function toggle(kind: "rj" | "programme", id: string, now: boolean) {
    if (!follows?.signedIn) {
      signInAndReturn();
      return;
    }
    setError("");
    try {
      await setFollow(kind, id, !now);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update.");
    }
  }

  const item = "flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm font-semibold text-zinc-800 hover:bg-orange-50";
  const tick = (on: boolean) => (
    <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${on ? "border-orange-600 bg-orange-600 text-white" : "border-zinc-300"}`} aria-hidden="true">
      {on ? <Check size={13} /> : null}
    </span>
  );
  const instagram = [
    ...hosts.filter((h) => h.instagram).map((h) => ({ label: h.name, handle: h.instagram! })),
    ...(station?.instagram ? [{ label: station.name, handle: station.instagram }] : []),
  ];

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-expanded={open}
        onClick={(e) => {
          // Open towards the side with room, so the menu stays on a phone screen.
          const r = e.currentTarget.getBoundingClientRect();
          setAlignRight(r.left + 256 > window.innerWidth - 8);
          setOpen((o) => !o);
        }}
        className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold ${followsAny ? "border-orange-300 bg-orange-50 text-orange-800" : "border-zinc-300 bg-white text-zinc-700 hover:bg-orange-50"}`}
      >
        {followsAny ? <Heart size={15} className="fill-current" aria-hidden="true" /> : <Plus size={15} aria-hidden="true" />}
        {followsAny ? "Following" : "Follow"}
      </button>
      {open ? (
        <div role="menu" aria-label="Follow" className={`absolute ${alignRight ? "right-0" : "left-0"} z-20 mt-2 w-64 rounded-xl border border-zinc-200 bg-white p-1.5 shadow-lg`}>
          {programme.id ? (
            <button type="button" role="menuitemcheckbox" aria-checked={followsProgramme} onClick={() => void toggle("programme", programme.id!, followsProgramme)} className={item}>
              {tick(followsProgramme)} <span className="min-w-0">The programme<span className="block text-xs font-normal text-zinc-500">{programme.name}</span></span>
            </button>
          ) : null}
          {hosts.map((h) => {
            const on = Boolean(follows?.rjIds.has(h.id));
            return (
              <button key={h.id} type="button" role="menuitemcheckbox" aria-checked={on} onClick={() => void toggle("rj", h.id, on)} className={item}>
                {tick(on)} <span className="min-w-0">The RJ<span className="block text-xs font-normal text-zinc-500">{h.name}</span></span>
              </button>
            );
          })}
          {instagram.length ? <p className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">On Instagram</p> : null}
          {instagram.map((ig) => (
            <a key={ig.handle} role="menuitem" href={`https://www.instagram.com/${ig.handle}/`} target="_blank" rel="noopener noreferrer" className={item}>
              <InstagramIcon size={16} className="shrink-0 text-pink-600" /> {ig.label} <span className="text-xs font-normal text-zinc-500">@{ig.handle}</span>
            </a>
          ))}
          {follows && !follows.signedIn ? <p className="px-3 py-1 text-xs text-zinc-500">Sign in to follow. We&apos;ll show their shows first.</p> : null}
          {error ? <p className="px-3 py-1 text-xs text-red-700">{error}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
