import { describe, expect, it } from 'vitest';
import { parseShare, scoreDay, gameToday, puzzleDay, type ParseResult } from '../supabase/functions/_shared/games';

const TORONTO = 'America/Toronto';
const SYDNEY = 'Australia/Sydney';
const at = (iso: string) => new Date(iso);
const p = (text: string) => parseShare(text) as ParseResult;

const WORDLE_1990 = `Wordle 1,990 5/6\n\n⬛🟨⬛🟩⬛\n🟩🟩🟩🟩🟩`;
const GLOBLE_NOV30 = `🌎 Nov 30, 2026 🌍\n🔥 1 | Avg. Guesses: 9.33\n🟥🟥🟥🟥🟧🟥🟥🟩 = 8\n\nhttps://globle-game.com\n#globle`;
const MAPTAP_NOV30 = `www.maptap.gg November 30\n99🔥 94🏅 88🎉 94🏅 71😐\nFinal score: 864`;
const KRILLION_138 = `Krillion #138 🦐\n325\n\n🌟🐟🐟🫧🫧🏮🦑`;

describe('scoreDay', () => {
  it('files a late-evening Toronto post on the puzzle’s day, not the UTC day', () => {
    // 10:56pm Nov 30 in Toronto = 03:56 Dec 1 UTC: the bug that filed these under Dec 1.
    const now = at('2026-12-01T03:56:30Z');
    expect(scoreDay(p(GLOBLE_NOV30), TORONTO, now)).toMatchObject({ ok: true, day: '2026-11-30', from: 'puzzle' });
    expect(scoreDay(p(MAPTAP_NOV30), TORONTO, now)).toMatchObject({ ok: true, day: '2026-11-30', from: 'puzzle' });
    expect(scoreDay(p(WORDLE_1990), TORONTO, now)).toMatchObject({ ok: true, day: '2026-11-30', from: 'puzzle' });
  });

  it('rejects anything but today’s puzzle, naming both days', () => {
    const r = scoreDay(p(WORDLE_1990), TORONTO, at('2026-12-01T15:00:00Z'));
    expect(r).toMatchObject({ ok: false, day: '2026-11-30', today: '2026-12-01' });
    expect(!r.ok && r.message).toBe('That’s the Nov 30 Wordle. Only today’s (Dec 1) can be posted.');
  });

  it('lets Sydney post the next Wordle while Toronto is still on the last one', () => {
    const now = at('2026-11-30T20:00:00Z'); // 7am Dec 1 in Sydney, 3pm Nov 30 in Toronto
    const wordle1991 = WORDLE_1990.replace('1,990', '1,991');
    expect(scoreDay(p(wordle1991), SYDNEY, now)).toMatchObject({ ok: true, day: '2026-12-01' });
    expect(scoreDay(p(wordle1991), TORONTO, now)).toMatchObject({ ok: false });
  });

  it('runs Krillion on Eastern time for everyone', () => {
    const now = at('2026-11-30T22:00:00Z'); // 9am Dec 1 in Sydney, 5pm Nov 30 Eastern
    expect(gameToday('krillion', SYDNEY, now)).toBe('2026-11-30');
    expect(scoreDay(p(KRILLION_138), SYDNEY, now)).toMatchObject({ ok: true, day: '2026-11-30' });
  });

  it('moves the Mini to the next day when NYT releases it (10pm weekdays, 6pm for weekend puzzles)', () => {
    expect(gameToday('mini', TORONTO, at('2026-12-01T02:59:00Z'))).toBe('2026-11-30'); // Mon 9:59pm ET
    expect(gameToday('mini', TORONTO, at('2026-12-01T03:00:00Z'))).toBe('2026-12-01'); // Mon 10:00pm ET
    expect(gameToday('mini', TORONTO, at('2026-12-04T23:30:00Z'))).toBe('2026-12-05'); // Fri 6:30pm ET → Sat puzzle
    expect(gameToday('mini', TORONTO, at('2026-12-03T23:30:00Z'))).toBe('2026-12-03'); // Thu 6:30pm ET, Fri puzzle not out
  });

  it('falls back to the game’s clock when the share text has no date', () => {
    const tg = p(`I scored 12,345/50,000 on TimeGuessr`);
    expect(scoreDay(tg, TORONTO, at('2026-12-01T03:00:00Z'))).toMatchObject({ ok: true, day: '2026-11-30', from: 'clock' });
  });

  it('uses Toronto when the timezone is missing or bogus', () => {
    expect(gameToday('wordle', 'Not/AZone', at('2026-12-01T03:00:00Z'))).toBe('2026-11-30');
    expect(gameToday('wordle', '', at('2026-12-01T03:00:00Z'))).toBe('2026-11-30');
  });
});

describe('puzzleDay', () => {
  it('maps puzzle numbers to dates', () => {
    expect(puzzleDay(p(`Strands #600\n“Through the ages”\n🔵🔵🟡`), '2025-10-24')).toBe('2025-10-24');
    expect(puzzleDay(p(`Connections\nPuzzle #600\n🟪🟪🟪🟪\n🟦🟦🟦🟦\n🟩🟩🟩🟩\n🟨🟨🟨🟨`), '2025-01-31')).toBe('2025-01-31');
    expect(puzzleDay(p(`Framed #1725\n🎥 🟥 🟥 🟩 ⬛ ⬛ ⬛\n\nhttps://framed.wtf`), '2026-11-30')).toBe('2026-11-30');
  });

  it('picks the nearest year for MapTap dates', () => {
    const dec31 = p(`www.maptap.gg December 31\n90🔥 90🔥 90🔥 90🔥 90🔥\nFinal score: 900`);
    expect(puzzleDay(dec31, '2027-01-01')).toBe('2026-12-31');
    expect(puzzleDay(p(MAPTAP_NOV30), '2026-11-30')).toBe('2026-11-30');
  });
});
