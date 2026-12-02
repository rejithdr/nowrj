import { readFrequency, readInstagram } from './social-rules';

describe('social rules', () => {
  it('reads Instagram names in the forms people type', () => {
    expect(readInstagram('@ClubFM.Kerala')).toEqual({ instagram: 'clubfm.kerala' });
    expect(readInstagram('https://www.instagram.com/rj_anu/?hl=en')).toEqual({ instagram: 'rj_anu' });
    expect(readInstagram('instagram.com/rj.rafi')).toEqual({ instagram: 'rj.rafi' });
    expect(readInstagram('')).toEqual({ instagram: null });
    expect(readInstagram(null)).toEqual({ instagram: null });
    expect('error' in readInstagram('rj anu')).toBe(true);
    expect('error' in readInstagram('a..b')).toBe(true);
    expect('error' in readInstagram('javascript:alert(1)')).toBe(true);
  });

  it('reads FM frequencies', () => {
    expect(readFrequency('94.3')).toEqual({ frequency: '94.3 FM' });
    expect(readFrequency('104.8 fm')).toEqual({ frequency: '104.8 FM' });
    expect(readFrequency('91.9 MHz')).toEqual({ frequency: '91.9 FM' });
    expect(readFrequency('')).toEqual({ frequency: null });
    expect('error' in readFrequency('12.5')).toBe(true);
    expect('error' in readFrequency('Club FM')).toBe(true);
  });
});
