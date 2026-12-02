/** Rules for "Request a call back" (pure: no Nest imports, so they can be unit tested). */

export const CALL_BACK_STATUSES = ['new', 'called', 'no_answer', 'done', 'cancelled'] as const;
export type CallBackStatus = (typeof CALL_BACK_STATUSES)[number];

/** Phone numbers are cleared this long after the request. */
export const CALL_BACK_KEEP_DAYS = 30;
/** Call backs one listener may ask for in a day, across shows. */
export const MAX_CALL_BACKS_PER_DAY = 5;

const DAY = 24 * 3600 * 1000;

/** Open from 24 hours before the show until it ends (not for cancelled shows). */
export function callBackOpen(startsAt: Date, endsAt: Date, status: string, now = new Date()) {
  return status === 'scheduled' && now.getTime() >= startsAt.getTime() - DAY && now.getTime() < endsAt.getTime();
}

/** A phone number the studio can dial: 10-digit Indian mobile, or + and 8 to 15 digits. */
export function readCallBackPhone(value: unknown): { phone: string } | { error: string } {
  if (typeof value !== 'string' || !value.trim()) return { error: 'Enter your phone number.' };
  const raw = value.trim().replace(/[\s-]/g, '');
  if (/^[6-9]\d{9}$/.test(raw)) return { phone: `+91${raw}` };
  if (/^0[6-9]\d{9}$/.test(raw)) return { phone: `+91${raw.slice(1)}` };
  if (/^91[6-9]\d{9}$/.test(raw)) return { phone: `+${raw}` };
  if (/^\+\d{8,15}$/.test(raw)) return { phone: raw };
  return { error: 'Enter a 10-digit mobile number, or a number starting with + and the country code.' };
}
