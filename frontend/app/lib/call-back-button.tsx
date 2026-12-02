"use client";

import { useState } from "react";
import { LoaderCircle, PhoneIncoming, X } from "lucide-react";
import { api, isSignedIn, signInAndReturn } from "./ui";

type Mine = { available: boolean; open: boolean; request: { id: string; status: string; note: string | null } | null };
const PHONE_KEY = "nowrj_call_back_phone";

const STATUS: Record<string, string> = {
  new: "Call back requested. The studio may call you during the show, so keep your phone close.",
  called: "The studio called you.",
  no_answer: "The studio tried to call you but couldn't get through.",
  done: "Done. Thanks for taking part!",
};

/** "Request a call back": the studio calls the listener during the show. */
export default function CallBackButton({ showId, programmeName }: { showId: string; programmeName: string }) {
  const [open, setOpen] = useState(false);
  const [mine, setMine] = useState<Mine | null>(null);
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function toggle() {
    if (open) {
      setOpen(false);
      return;
    }
    if (!(await isSignedIn())) {
      signInAndReturn();
      return;
    }
    setOpen(true);
    setError("");
    try {
      setMine(await api<Mine>(`/shows/${showId}/call-back`));
      try {
        setPhone((p) => p || localStorage.getItem(PHONE_KEY) || "");
      } catch {
        /* storage blocked */
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load.");
    }
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api(`/shows/${showId}/call-back`, { method: "POST", body: JSON.stringify({ phone, note: note.trim() || null }) });
      try {
        localStorage.setItem(PHONE_KEY, phone.trim());
      } catch {
        /* storage blocked */
      }
      setMine(await api<Mine>(`/shows/${showId}/call-back`));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send.");
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    setBusy(true);
    setError("");
    try {
      await api(`/shows/${showId}/call-back`, { method: "DELETE" });
      setMine(await api<Mine>(`/shows/${showId}/call-back`));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not cancel.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="w-full sm:w-auto">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => void toggle()}
        className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-4 text-sm font-semibold text-emerald-800 hover:bg-emerald-100"
      >
        <PhoneIncoming size={15} aria-hidden="true" /> Request a call back
      </button>
      {open ? (
        <div className="mt-2 rounded-2xl border border-emerald-200 bg-white p-4 text-sm shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <p className="font-bold text-zinc-900">Ask {programmeName} to call you</p>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="-m-1 rounded-full p-1 text-zinc-500 hover:bg-zinc-100">
              <X size={16} aria-hidden="true" />
            </button>
          </div>
          {!mine ? (
            error ? <p className="mt-2 text-red-700">{error}</p> : <p className="mt-2 text-zinc-600"><LoaderCircle size={14} className="mr-1 inline animate-spin" aria-hidden="true" />Loading…</p>
          ) : mine.request ? (
            <div className="mt-2">
              <p className="rounded-xl bg-emerald-50 px-3 py-2 font-semibold text-emerald-900" role="status">{STATUS[mine.request.status] ?? STATUS.new}</p>
              {mine.request.status === "new" ? (
                <button type="button" disabled={busy} onClick={() => void cancel()} className="mt-2 text-sm font-semibold text-zinc-600 hover:underline">
                  Cancel my request
                </button>
              ) : null}
            </div>
          ) : !mine.available || !mine.open ? (
            <p className="mt-2 text-zinc-600">{!mine.available ? "This programme isn't taking call-back requests." : "Call-back requests open 24 hours before the show."}</p>
          ) : (
            <form onSubmit={(e) => void send(e)} className="mt-2 space-y-3">
              <div>
                <label htmlFor={`cb-phone-${showId}`} className="block font-semibold text-zinc-800">Your phone number</label>
                <input
                  id={`cb-phone-${showId}`}
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="98765 43210"
                  className="mt-1 min-h-11 w-full rounded-xl border border-zinc-300 px-3 text-zinc-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
                />
              </div>
              <div>
                <label htmlFor={`cb-note-${showId}`} className="block font-semibold text-zinc-800">What would you like to talk about? <span className="font-normal text-zinc-500">(optional)</span></label>
                <input
                  id={`cb-note-${showId}`}
                  maxLength={200}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="I want to wish my mother a happy birthday"
                  className="mt-1 min-h-11 w-full rounded-xl border border-zinc-300 px-3 text-zinc-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
                />
              </div>
              <p className="text-xs text-zinc-500">Only the show&apos;s RJs and station team see your number. It is deleted after 30 days. Your call may go on air.</p>
              {error ? <p className="text-red-700">{error}</p> : null}
              <button type="submit" disabled={busy} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-emerald-600 px-5 font-semibold text-white hover:bg-emerald-700 disabled:opacity-60">
                {busy ? <LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> : <PhoneIncoming size={16} aria-hidden="true" />} Ask them to call me
              </button>
            </form>
          )}
        </div>
      ) : null}
    </div>
  );
}
