"use client";

import { DEFAULT_QUESTION_NOTICE, type InteractionType } from "./interaction";

const labelClass = "mb-1.5 block text-sm font-medium text-zinc-800";

/** "What listeners can send" plus the notice for question programmes; used by RJ and station forms. */
export function InteractionSettings({
  id,
  type,
  notice,
  onType,
  onNotice,
}: {
  id: string;
  type: InteractionType;
  notice: string;
  onType: (type: InteractionType) => void;
  onNotice: (text: string) => void;
}) {
  return (
    <fieldset>
      <legend className={labelClass}>What listeners can send</legend>
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["song", "Song requests"],
            ["question", "Ask a question"],
          ] as const
        ).map(([value, label]) => (
          <label
            key={value}
            className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm font-semibold ${
              type === value ? "border-orange-600 bg-orange-50 text-orange-800" : "border-zinc-300 bg-white text-zinc-700"
            }`}
          >
            <input type="radio" name={`type-${id}`} value={value} checked={type === value} onChange={() => onType(value)} className="accent-orange-600" />
            {label}
          </label>
        ))}
      </div>
      {type === "question" ? (
        <div className="mt-3">
          <label htmlFor={`notice-${id}`} className={labelClass}>Notice shown above the question box</label>
          <textarea
            id={`notice-${id}`}
            rows={2}
            maxLength={300}
            value={notice}
            onChange={(e) => onNotice(e.target.value)}
            placeholder={DEFAULT_QUESTION_NOTICE}
            className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-zinc-900 outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100"
          />
          <p className="mt-1 text-xs text-zinc-500">Leave empty to use: “{DEFAULT_QUESTION_NOTICE}”</p>
        </div>
      ) : null}
    </fieldset>
  );
}

/** Minutes before the show; 0 = no set time. Matches the server's list. */
export const REVIEW_CHOICES = [0, 15, 30, 45, 60, 90, 120, 180] as const;

/** "I review requests … before the show": listeners are told when they'll know. */
export function ReviewTimeSetting({ id, minutes, onMinutes }: { id: string; minutes: number; onMinutes: (minutes: number) => void }) {
  return (
    <div>
      <label htmlFor={`review-${id}`} className={labelClass}>When the RJ picks listener requests</label>
      <select
        id={`review-${id}`}
        value={minutes}
        onChange={(e) => onMinutes(Number(e.target.value))}
        className="min-h-11 w-full max-w-72 rounded-xl border border-zinc-300 bg-white px-3 text-zinc-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-200"
      >
        {REVIEW_CHOICES.map((m) => (
          <option key={m} value={m}>
            {m === 0 ? "No set time" : m < 60 ? `${m} minutes before the show` : m === 60 ? "1 hour before the show" : `${m / 60} hours before the show`.replace("1.5 hours", "1½ hours")}
          </option>
        ))}
      </select>
      <p className="mt-1 text-xs text-zinc-500">
        Listeners see this when they send. At that time the RJ picks what they&apos;ll read and roughly when, and listeners find out straight away.
      </p>
    </div>
  );
}

/** "Listeners can ask for a call back": a button on live and coming shows; the studio calls them. */
export function CallBackSetting({ id, on, onChange }: { id: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label htmlFor={`callback-${id}`} className="flex cursor-pointer items-start gap-3 rounded-xl border border-zinc-200 p-3">
      <input id={`callback-${id}`} type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="mt-1 h-5 w-5 accent-orange-600" />
      <span>
        <span className="block font-semibold text-zinc-900">Listeners can ask for a call back</span>
        <span className="block text-xs text-zinc-500">
          Shows a &ldquo;Request a call back&rdquo; button on live and coming shows. Their numbers appear in Listener messages for the studio to call.
        </span>
      </span>
    </label>
  );
}
