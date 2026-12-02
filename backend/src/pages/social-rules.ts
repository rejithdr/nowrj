/** Instagram handles and station frequency, as typed by RJs and station staff (pure; unit tested). */

/** Accepts "@club.fm", "club.fm" or an instagram.com link; null clears it. */
export function readInstagram(value: unknown): { instagram: string | null } | { error: string } {
  if (value === null || (typeof value === 'string' && !value.trim())) return { instagram: null };
  if (typeof value !== 'string') return { error: 'Enter an Instagram name, like @clubfm.' };
  let t = value.trim();
  const link = /^(?:https?:\/\/)?(?:www\.)?instagram\.com\/([^/?#\s]+)/i.exec(t);
  if (link) t = link[1];
  t = t.replace(/^@/, '');
  if (!/^[A-Za-z0-9._]{1,30}$/.test(t) || /^\.|\.$|\.\./.test(t)) {
    return { error: 'That is not an Instagram name. Use letters, numbers, dots and underscores, like @clubfm.' };
  }
  return { instagram: t.toLowerCase() };
}

/** "94.3 FM", "104.8", "91.9 MHz"; shown to listeners as written (tidied). */
export function readFrequency(value: unknown): { frequency: string | null } | { error: string } {
  if (value === null || (typeof value === 'string' && !value.trim())) return { frequency: null };
  if (typeof value !== 'string') return { error: 'Enter the frequency, like 94.3 FM.' };
  const t = value.trim().replace(/\s+/g, ' ');
  const m = /^(\d{2,3}(?:\.\d{1,2})?)\s*(fm|mhz)?$/i.exec(t);
  if (!m) return { error: 'Enter the frequency, like 94.3 FM.' };
  const n = Number(m[1]);
  if (n < 87 || n > 108.1) return { error: 'FM frequencies are between 87 and 108.' };
  return { frequency: `${m[1]} FM` };
}
