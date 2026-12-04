import { describe, expect, it } from 'vitest';
import { gameStats, formatAvg, MIN_PLAYS, cardFront, CARD_ROWS } from '../src/lib/gameStats';
import { rankBoard } from '../src/lib/standings';
import type { Score } from '../src/lib/types';

let id = 0;
/** A Wordle-style score: `score` guesses (7 = failed), points from the real table. */
const wordle = (user: string, day: string, guesses: number, created = '12:00'): Score => ({
  id: ++id, user_id: user, game_id: 'wordle', day, score: guesses, failed: guesses === 7,
  points: [0, 100, 90, 75, 60, 40, 20, 0][guesses], display: guesses === 7 ? 'X/6' : `${guesses}/6`,
  puzzle: null, meta: {}, source: 'app', created_at: `${day}T${created}:00Z`,
});
const day = (n: number) => `2026-11-${String(n).padStart(2, '0')}`;
/** `n` plays for `user`, one per day starting on the 1st, using `guesses` in turn. */
const plays = (user: string, guesses: number[]) => guesses.map((g, i) => wordle(user, day(i + 1), g));

describe('gameStats', () => {
  it('best average needs MIN_PLAYS plays, and averages only the days someone played', () => {
    expect(MIN_PLAYS).toBe(5);
    const scores = [
      ...plays('a', [3, 3, 4, 4, 4]),      // avg 3.6 over 5 plays
      ...plays('b', [2, 2, 2, 2]),         // avg 2.0 but only 4 plays: not eligible
      ...plays('c', [4, 4, 4, 4, 4]),      // avg 4.0 over 5 plays
    ];
    const s = gameStats(scores, ['a', 'b', 'c'], 'wordle', 'b');
    expect(s.bestAvg).toEqual({ userId: 'a', avg: 3.6 });
    expect(s.me).toMatchObject({ played: 4, avg: 2, rank: undefined });
  });

  it('a failed Wordle counts as 7 in the average', () => {
    const s = gameStats(plays('a', [3, 7, 3, 7, 5]), ['a'], 'wordle', 'a');
    expect(s.me.avg).toBe(5);
  });

  it('lower is better for guess games: rank 1 is the lowest average, ties share', () => {
    const scores = [...plays('a', [4, 4, 4, 4, 4]), ...plays('b', [3, 3, 3, 3, 3]), ...plays('c', [4, 4, 4, 4, 4])];
    expect(gameStats(scores, ['a', 'b', 'c'], 'wordle', 'b').me.rank).toBe(1);
    expect(gameStats(scores, ['a', 'b', 'c'], 'wordle', 'a').me.rank).toBe(2);
    expect(gameStats(scores, ['a', 'b', 'c'], 'wordle', 'c').me.rank).toBe(2);
  });

  it('higher is better for points games like MapTap', () => {
    const map = (u: string, v: number, d: number): Score => ({ ...wordle(u, day(d), 3), game_id: 'maptap', score: v, points: v / 10, display: String(v) });
    const scores = [1, 2, 3, 4, 5].flatMap((d) => [map('a', 700, d), map('b', 900, d)]);
    const s = gameStats(scores, ['a', 'b'], 'maptap', 'a');
    expect(s.bestAvg?.userId).toBe('b');
    expect(s.me.rank).toBe(2);
    expect(s.record?.display).toBe('900');
  });

  it('the record goes to whoever got it first on a tie', () => {
    const scores = [wordle('b', day(5), 2), wordle('a', day(3), 2, '18:00'), wordle('c', day(3), 2, '09:00'), wordle('a', day(9), 3)];
    expect(gameStats(scores, ['a', 'b', 'c'], 'wordle', 'a').record?.user_id).toBe('c');
  });

  it('most wins counts days with 2+ players, ties go to whoever got there first', () => {
    const scores = [
      wordle('a', day(1), 2), wordle('b', day(1), 4),
      wordle('b', day(2), 2), wordle('a', day(2), 4),
      wordle('b', day(3), 2),                         // b alone: not a win
    ];
    expect(gameStats(scores, ['a', 'b'], 'wordle', 'a').mostWins).toEqual({ userId: 'a', wins: 1 });
  });

  it('your best, and nothing for someone who never played', () => {
    const scores = plays('a', [5, 3, 4]);
    expect(gameStats(scores, ['a', 'z'], 'wordle', 'a').me.best?.display).toBe('3/6');
    expect(gameStats(scores, ['a', 'z'], 'wordle', 'z').me).toEqual({ played: 0, avg: undefined, best: undefined, rank: undefined });
  });

  it('ignores other games and non-members', () => {
    const scores = [...plays('a', [3, 3, 3, 3, 3]), { ...wordle('a', day(9), 1), game_id: 'framed' }, ...plays('x', [1, 1, 1, 1, 1])];
    const s = gameStats(scores, ['a'], 'wordle', 'a');
    expect(s.bestAvg?.userId).toBe('a');
    expect(s.record?.display).toBe('3/6');
  });
});

describe('formatAvg', () => {
  it('uses each game’s units', () => {
    expect(formatAvg('wordle', 3.64)).toBe('3.6');
    expect(formatAvg('mini', 47.6)).toBe('0:48');
    expect(formatAvg('yeastimate', 1609.4)).toBe('1,609');
    expect(formatAvg('plane', 1742)).toBe('1,742 m');
  });
});

describe('cardFront', () => {
  const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`);
  /** Today's board where the given players posted, best first. */
  const posted = (...users: string[]) => rankBoard(users.map((u, i) => ({ ...wordle(u, day(1), 3), points: 100 - i })));

  it('lists the whole league: posters in rank order, then everyone else in join order', () => {
    const f = cardFront(posted('p3', 'p1'), ids(4), 'p2');
    expect(f.rows.map((r) => [r.userId, r.ranked?.rank ?? null])).toEqual([['p3', 1], ['p1', 2], ['p2', null], ['p4', null]]);
    expect(f.hidden).toEqual([]);
    expect(f.slots).toBe(4);
  });

  it('small leagues reserve one slot per member', () => {
    expect(cardFront([], ids(2), 'p1').slots).toBe(2);
  });

  it('caps big leagues at CARD_ROWS plus a "+N" line', () => {
    expect(CARD_ROWS).toBe(6);
    const f = cardFront(posted('p1', 'p2'), ids(10), 'p1');
    expect(f.rows).toHaveLength(6);
    expect(f.hidden.map((h) => h.userId)).toEqual(['p7', 'p8', 'p9', 'p10']);
    expect(f.hidden.every((h) => !h.posted)).toBe(true);
    expect(f.slots).toBe(7);
  });

  it('always shows my row: if I’d be cut, I take the last place', () => {
    const f = cardFront(posted('p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p9'), ids(10), 'p9');
    expect(f.rows.map((r) => r.userId)).toEqual(['p1', 'p2', 'p3', 'p4', 'p5', 'p9']);
    expect(f.rows[5].ranked?.rank).toBe(8);
    expect(f.hidden.map((h) => [h.userId, h.posted])).toEqual([['p6', true], ['p7', true], ['p8', false], ['p10', false]]);
  });

  it('every card in a league gets the same slot count, however many have posted', () => {
    const slots = [posted(), posted('p1'), posted('p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8')].map((b) => cardFront(b, ids(8), 'p1').slots);
    expect(new Set(slots).size).toBe(1);
  });
});
