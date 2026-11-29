import { activityState, arrivedAfterReview, canSignalOnAir, icsCalendar, parseReviewMinutes, reviewAt, slotCount, slotRange, validSlot } from './review-rules';

const start = new Date('2026-12-01T03:30:00Z'); // 9:00 IST
const end = new Date('2026-12-01T04:30:00Z'); // 10:00 IST
const min = (n: number) => n * 60 * 1000;

describe('review rules', () => {
  it('accepts only the listed review times', () => {
    expect(parseReviewMinutes(60)).toBe(60);
    expect(parseReviewMinutes('30')).toBe(30);
    expect(parseReviewMinutes(0)).toBe(0);
    expect(parseReviewMinutes(undefined)).toBeUndefined();
    expect(typeof parseReviewMinutes(20)).toBe('string');
    expect(typeof parseReviewMinutes('soon')).toBe('string');
  });

  it('works out the review time', () => {
    expect(reviewAt(start, 60)?.toISOString()).toBe('2026-12-01T02:30:00.000Z');
    expect(reviewAt(start, 0)).toBeNull();
    expect(arrivedAfterReview(new Date(start.getTime() - min(30)), start, 60)).toBe(true);
    expect(arrivedAfterReview(new Date(start.getTime() - min(90)), start, 60)).toBe(false);
    expect(arrivedAfterReview(new Date(start.getTime() - min(5)), start, 0)).toBe(false);
  });

  it('splits a show into 15-minute parts', () => {
    expect(slotCount(start, end)).toBe(4);
    expect(slotCount(start, new Date(start.getTime() + min(50)))).toBe(4);
    expect(slotCount(start, new Date(start.getTime() + min(5)))).toBe(1);
    const last = slotRange(start, new Date(start.getTime() + min(50)), 3);
    expect(last.from.toISOString()).toBe('2026-12-01T04:15:00.000Z');
    expect(last.to.toISOString()).toBe('2026-12-01T04:20:00.000Z');
    expect(validSlot(3, start, end)).toBe(3);
    expect(validSlot(null, start, end)).toBeNull();
    expect(typeof validSlot(4, start, end)).toBe('string');
    expect(typeof validSlot(1.5, start, end)).toBe('string');
  });

  it('allows Going on air soon from 15 minutes before until the end', () => {
    expect(canSignalOnAir(start, end, new Date(start.getTime() - min(20)))).toBe(false);
    expect(canSignalOnAir(start, end, new Date(start.getTime() - min(10)))).toBe(true);
    expect(canSignalOnAir(start, end, end)).toBe(false);
  });

  it('gives each request one state for the listener', () => {
    const before = new Date(start.getTime() - min(30));
    const show = { endsAt: end, status: 'scheduled' };
    const base = { status: 'new', seenAt: null, plannedSlot: null, goingOnAirAt: null };
    expect(activityState(base, show, before)).toBe('sent');
    expect(activityState({ ...base, seenAt: before }, show, before)).toBe('seen');
    expect(activityState({ ...base, plannedSlot: 1 }, show, before)).toBe('picked');
    expect(activityState({ ...base, plannedSlot: 1, goingOnAirAt: before }, show, before)).toBe('going_on_air');
    expect(activityState({ ...base, status: 'played' }, show, end)).toBe('aired');
    expect(activityState({ ...base, status: 'skipped' }, show, before)).toBe('not_picked');
    expect(activityState({ ...base, plannedSlot: 1 }, show, end)).toBe('not_picked');
    expect(activityState(base, { endsAt: end, status: 'cancelled' }, before)).toBe('not_picked');
  });

  it('writes a valid calendar with a reminder', () => {
    const ics = icsCalendar('NowRJ', [
      { uid: 'a', start, end, title: 'Morning show, with RJ Anu; Club FM', alarmMinutes: 10, url: 'https://nowrj.com/programme/x' },
    ]);
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics).toContain('DTSTART:20261201T033000Z');
    expect(ics).toContain('SUMMARY:Morning show\\, with RJ Anu\; Club FM');
    expect(ics).toContain('TRIGGER:-PT10M');
    expect(ics.split('\r\n').every((l) => Buffer.byteLength(l, 'utf8') <= 75)).toBe(true);
  });

  it('folds long Malayalam lines without breaking characters', () => {
    const ics = icsCalendar('NowRJ', [{ uid: 'b', start, end, title: 'ഗുഡ് മോർണിംഗ് തൃശൂർ 🎂 '.repeat(6) }]);
    expect(ics.split('\r\n').every((l) => Buffer.byteLength(l, 'utf8') <= 75)).toBe(true);
    expect(ics).not.toContain('\uFFFD');
  });
});
