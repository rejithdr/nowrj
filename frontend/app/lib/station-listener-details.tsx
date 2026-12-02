"use client";

import { useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { api, inputClass, labelClass, Notice, primaryButton } from "./ui";

/** The station's frequency and Instagram, shown to listeners on show cards and the station page. */
export function StationListenerDetails({ stationId, readOnly }: { stationId: string; readOnly: boolean }) {
  const [frequency, setFrequency] = useState("");
  const [instagram, setInstagram] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    let alive = true;
    api<{ frequency: string | null; instagram: string | null }>(`/stations/${stationId}/listener-details`)
      .then((d) => {
        if (!alive) return;
        setFrequency(d.frequency ?? "");
        setInstagram(d.instagram ? `@${d.instagram}` : "");
        setLoaded(true);
      })
      .catch(() => alive && setLoaded(true));
    return () => {
      alive = false;
    };
  }, [stationId]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const d = await api<{ frequency: string | null; instagram: string | null }>(`/stations/${stationId}/listener-details`, {
        method: "PATCH",
        body: JSON.stringify({ frequency: frequency.trim() || null, instagram: instagram.trim() || null }),
      });
      setFrequency(d.frequency ?? "");
      setInstagram(d.instagram ? `@${d.instagram}` : "");
      setMessage({ kind: "ok", text: "Saved. Listeners see this on show cards and your station page." });
    } catch (err) {
      setMessage({ kind: "error", text: err instanceof Error ? err.message : "Could not save." });
    } finally {
      setBusy(false);
    }
  }

  if (!loaded) return <p className="mt-3 text-sm text-zinc-600"><LoaderCircle size={14} className="mr-1 inline animate-spin" aria-hidden="true" />Loading…</p>;
  return (
    <form onSubmit={(e) => void save(e)} className="mt-3 grid gap-3 rounded-2xl border border-zinc-200 bg-white p-4 sm:grid-cols-2">
      <div>
        <label htmlFor={`freq-${stationId}`} className={labelClass}>Frequency</label>
        <input id={`freq-${stationId}`} className={inputClass} value={frequency} onChange={(e) => setFrequency(e.target.value)} placeholder="94.3 FM" disabled={readOnly} maxLength={20} />
      </div>
      <div>
        <label htmlFor={`ig-${stationId}`} className={labelClass}>Station Instagram (optional)</label>
        <input id={`ig-${stationId}`} className={inputClass} value={instagram} onChange={(e) => setInstagram(e.target.value)} placeholder="@yourstation" disabled={readOnly} maxLength={80} autoCapitalize="none" autoCorrect="off" />
      </div>
      {readOnly ? null : (
        <div className="sm:col-span-2">
          <button type="submit" disabled={busy} className={primaryButton}>
            {busy ? <LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> : null} Save
          </button>
        </div>
      )}
      {message ? <div className="sm:col-span-2"><Notice kind={message.kind} text={message.text} /></div> : null}
    </form>
  );
}
