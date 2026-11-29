"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarPlus } from "lucide-react";
import { API_URL } from "./config";

/** Opens in the phone's calendar app on iPhone, or Google Calendar on Android. */
function feedLinks(feedPath: string) {
  const https = `${API_URL}${feedPath}`;
  const webcal = https.replace(/^https?:\/\//, "webcal://");
  return {
    apple: webcal,
    google: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`,
    file: https,
  };
}

/**
 * "Add to calendar" with a small menu: Google Calendar, the phone's own
 * calendar (iPhone), or a calendar file. `subscribe` feeds update themselves
 * when shows move; a single event is a one-off file.
 */
export default function CalendarButton({
  feedPath,
  subscribe = false,
  label = "Add to calendar",
  google,
  className = "",
}: {
  /** API path of the .ics feed or file, e.g. /calendar/programme/evening-drive.ics */
  feedPath: string;
  subscribe?: boolean;
  label?: string;
  /** For a single event: a ready Google Calendar link (subscriptions build their own). */
  google?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const links = feedLinks(feedPath);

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

  const item = "flex min-h-11 w-full items-center rounded-lg px-3 text-left text-sm font-semibold text-zinc-800 hover:bg-orange-50";
  return (
    <div ref={box} className={`relative ${className}`}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-zinc-300 bg-white px-4 text-sm font-semibold text-zinc-700 hover:bg-orange-50"
      >
        <CalendarPlus size={15} aria-hidden="true" /> {label}
      </button>
      {open ? (
        <div role="menu" aria-label={label} className="absolute left-0 z-20 mt-2 w-60 rounded-xl border border-zinc-200 bg-white p-1.5 shadow-lg">
          <a role="menuitem" href={subscribe ? links.google : google ?? links.file} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)} className={item}>
            Google Calendar (Android)
          </a>
          <a role="menuitem" href={subscribe ? links.apple : links.file} onClick={() => setOpen(false)} className={item}>
            iPhone or other calendar
          </a>
          <p className="px-3 pb-1 pt-1 text-xs text-zinc-500">
            {subscribe ? "Your calendar reminds you before each show and updates itself if a show moves." : "Your phone reminds you before it starts."}
          </p>
        </div>
      ) : null}
    </div>
  );
}
