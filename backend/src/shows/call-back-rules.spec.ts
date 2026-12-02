import { callBackOpen, readCallBackPhone } from './call-back-rules';

describe('call back rules', () => {
  const start = new Date('2026-12-03T03:30:00Z');
  const end = new Date('2026-12-03T04:30:00Z');
  const h = (n: number) => n * 3600 * 1000;

  it('opens 24 hours before and closes when the show ends', () => {
    expect(callBackOpen(start, end, 'scheduled', new Date(start.getTime() - h(25)))).toBe(false);
    expect(callBackOpen(start, end, 'scheduled', new Date(start.getTime() - h(23)))).toBe(true);
    expect(callBackOpen(start, end, 'scheduled', new Date(start.getTime() + h(0.5)))).toBe(true);
    expect(callBackOpen(start, end, 'scheduled', end)).toBe(false);
    expect(callBackOpen(start, end, 'cancelled', new Date(start.getTime() - h(1)))).toBe(false);
  });

  it('reads phone numbers the studio can dial', () => {
    expect(readCallBackPhone('98765 43210')).toEqual({ phone: '+919876543210' });
    expect(readCallBackPhone('09876543210')).toEqual({ phone: '+919876543210' });
    expect(readCallBackPhone('919876543210')).toEqual({ phone: '+919876543210' });
    expect(readCallBackPhone('+971501234567')).toEqual({ phone: '+971501234567' });
    expect('error' in readCallBackPhone('12345')).toBe(true);
    expect('error' in readCallBackPhone('5876543210')).toBe(true);
    expect('error' in readCallBackPhone('')).toBe(true);
    expect('error' in readCallBackPhone(undefined)).toBe(true);
  });
});
