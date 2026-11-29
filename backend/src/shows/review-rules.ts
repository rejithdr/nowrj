/**
 * Rules for the RJ's review before a show and for what a listener sees in
 * My activity. Pure functions (no Nest imports) so they can be unit-tested.
 */

export const SLOT_MINUTES = 15;
const MIN = 60 * 1000;

/** Choices for "I review requests … before the show" (0 = no set time). */
export const REVIEW_CHOICES = [0, 15, 30, 45, 60, 90, 120, 180] as const;

export function parseReviewMinutes(value: unknown): number | undefined | string {
  if (value === undefined) return undefined;
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof n !== 'number' || !(REVIEW_CHOICES as readonly number[]).includes(n)) {
    return 'Choose when you review requests: 15, 30, 45, 60, 90, 120 or 180 minutes before the show, or no set time.';
  }
  return n;
}

/** When the RJ reviews requests for a show, or null when there is no set time. */
export function reviewAt(startsAt: Date, minutesBefore: number): Date | null {
  return minutesBefore > 0 ? new Date(startsAt.getTime() - minutesBefore * MIN) : null;
}

/** How many 15-minute parts a show has (at least one). */
export function slotCount(startsAt: Date, endsAt: Date): number {
  return Math.max(1, Math.ceil((endsAt.getTime() - startsAt.getTime()) / (SLOT_MINUTES * MIN)));
}

/** The time range of one planned slot; the last one ends with the show. */
export function slotRange(startsAt: Date, endsAt: Date, slot: number): { from: Date; to: Date } {
  const from = new Date(startsAt.getTime() + slot * SLOT_MINUTES * MIN);
  const to = new Date(Math.min(from.getTime() + SLOT_MINUTES * MIN, endsAt.getTime()));
  return { from, to };
}

export function validSlot(value: unknown, startsAt: Date, endsAt: Date): number | null | string {
  if (value === null) return null;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value >= slotCount(startsAt, endsAt)) {
    return 'Choose a part of the show.';
  }
  return value;
}

/** "Going on air soon" can be tapped from 15 minutes before the show until it ends. */
export function canSignalOnAir(startsAt: Date, endsAt: Date, now: Date): boolean {
  return now.getTime() >= startsAt.getTime() - 15 * MIN && now.getTime() < endsAt.getTime();
}

export type ActivityState = 'sent' | 'seen' | 'picked' | 'going_on_air' | 'aired' | 'not_picked';

/** What the listener sees for one of their requests, dedications, messages or questions. */
export function activityState(
  r: { status: string; seenAt: Date | null; plannedSlot: number | null; goingOnAirAt: Date | null },
  show: { endsAt: Date; status: string },
  now: Date,
): ActivityState {
  if (r.status === 'played') return 'aired';
  if (r.status === 'skipped') return 'not_picked';
  // The show ended, or was cancelled, without it being read.
  if (show.status !== 'scheduled' || show.endsAt.getTime() <= now.getTime()) return 'not_picked';
  if (r.goingOnAirAt) return 'going_on_air';
  if (r.plannedSlot !== null) return 'picked';
  return r.seenAt ? 'seen' : 'sent';
}

/** Sent after the RJ's review time (they may still pick it). */
export function arrivedAfterReview(createdAt: Date, startsAt: Date, minutesBefore: number): boolean {
  const at = reviewAt(startsAt, minutesBefore);
  return Boolean(at && createdAt.getTime() > at.getTime());
}

// ------------------------------------------------------------------ iCalendar

function icsDate(d: Date) {
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

function icsText(s: string) {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Lines longer than 75 octets are folded, as the iCalendar format requires. */
function fold(line: string) {
  // Cut between whole characters (Malayalam letters, emoji), never inside one.
  const out: string[] = [];
  let current = '';
  let bytes = 0;
  for (const ch of Array.from(line)) {
    const size = Buffer.byteLength(ch, 'utf8');
    const limit = out.length ? 74 : 75; // continuation lines start with a space
    if (bytes + size > limit) {
      out.push(current);
      current = ' ';
      bytes = 1;
    }
    current += ch;
    bytes += size;
  }
  out.push(current);
  return out.join('\r\n');
}

export type IcsEvent = {
  uid: string;
  start: Date;
  end: Date;
  title: string;
  description?: string;
  url?: string;
  /** Minutes before the start for the phone's reminder. */
  alarmMinutes?: number;
  cancelled?: boolean;
};

export function icsCalendar(name: string, events: IcsEvent[], now = new Date()): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//NowRJ//Shows//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${icsText(name)}`,
    'X-WR-TIMEZONE:Asia/Kolkata',
    'REFRESH-INTERVAL;VALUE=DURATION:PT6H',
    'X-PUBLISHED-TTL:PT6H',
  ];
  for (const e of events) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.uid}@nowrj.com`,
      `DTSTAMP:${icsDate(now)}`,
      `DTSTART:${icsDate(e.start)}`,
      `DTEND:${icsDate(e.end)}`,
      `SUMMARY:${icsText(e.title)}`,
    );
    if (e.description) lines.push(`DESCRIPTION:${icsText(e.description)}`);
    if (e.url) lines.push(`URL:${e.url}`);
    if (e.cancelled) lines.push('STATUS:CANCELLED');
    if (e.alarmMinutes !== undefined && !e.cancelled) {
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(e.title)}`, `TRIGGER:-PT${e.alarmMinutes}M`, 'END:VALARM');
    }
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
