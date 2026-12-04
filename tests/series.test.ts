import { describe, expect, it } from 'vitest';
import { dailyRankRace, firstScoreDay, pointsRace } from '../src/lib/series';
import { carriedPlaces } from '../src/lib/standings';
import { addDays } from '../src/lib/dates';
import type { Score } from '../src/lib/types';

let id = 0;
const s = (user: string, game: string, day: string, points: number): Score => ({
  id: ++id, user_id: user, game_id: game, day, score: points, points, display: String(points),
  failed: false, puzzle: null, meta: {}, source: 'app', created_at: `${day}T12:00:00Z`,
});

describe('pointsRace', () => {
  const games = ['wordle', 'maptap'];

  it('builds daily running totals up to the end day and drops players with no scores', () => {
    const scores = [
      s('a', 'wordle', '2026-11-16', 90), s('a', 'maptap', '2026-11-16', 10),
      s('b', 'wordle', '2026-11-17', 60),
      s('a', 'wordle', '2026-11-18', 40),
      s('a', 'connections', '2026-11-18', 100), // not a league game
      s('z', 'wordle', '2026-11-18', 100),      // not a member
    ];
    const r = pointsRace(scores, ['a', 'b', 'c'], games, '2026-11-16', '2026-11-18', 'day');
    expect(r.xs).toEqual(['2026-11-16', '2026-11-17', '2026-11-18']);
    expect(r.lines).toEqual([
      { userId: 'a', values: [100, 100, 140] },
      { userId: 'b', values: [0, 60, 60] },
    ]);
  });

  it('Week / Month: each day is that day’s points alone, not a running total', () => {
    const scores = [
      s('a', 'wordle', '2026-11-16', 90), s('a', 'maptap', '2026-11-16', 10), // Mon: 100
      s('a', 'wordle', '2026-11-17', 60),                                   // Tue: 60
      s('b', 'wordle', '2026-11-16', 40), s('b', 'wordle', '2026-11-18', 70), // b skips Tue
    ];
    const r = pointsRace(scores, ['a', 'b'], games, '2026-11-16', '2026-11-18', 'day', false);
    expect(r.cumulative).toBe(false);
    expect(r.lines).toEqual([
      { userId: 'a', values: [100, 60, 0] },
      { userId: 'b', values: [40, 0, 70] },
    ]);
  });

  it('buckets by week (Monday keys) for all time', () => {
    const scores = [s('a', 'wordle', '2026-11-04', 50), s('a', 'wordle', '2026-11-08', 25), s('a', 'wordle', '2026-11-20', 10)];
    const r = pointsRace(scores, ['a'], games, '2026-11-04', '2026-11-24', 'week');
    expect(r.xs).toEqual(['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23']);
    expect(r.lines[0].values).toEqual([75, 75, 85, 85]);
  });

  it('finds the first scored day among members and league games', () => {
    const scores = [s('a', 'wordle', '2026-03-02', 1), s('z', 'wordle', '2026-01-01', 1), s('a', 'connections', '2026-02-01', 1)];
    expect(firstScoreDay(scores, ['a'], games)).toBe('2026-03-02');
    expect(firstScoreDay([], ['a'], games)).toBeNull();
  });
});

describe('dailyRankRace (Week / Month)', () => {
  const games = ['wordle'];

  it('ranks each day by that day’s points alone, not the running total', () => {
    // a wins big on Monday, but b wins Tuesday: b is 1st on Tuesday even though a leads overall.
    const scores = [
      s('a', 'wordle', '2026-11-16', 100), s('b', 'wordle', '2026-11-16', 20),
      s('a', 'wordle', '2026-11-17', 30), s('b', 'wordle', '2026-11-17', 60),
    ];
    const r = dailyRankRace(scores, ['a', 'b'], games, '2026-11-16', '2026-11-16', '2026-11-17');
    expect(r.xs).toEqual(['2026-11-16', '2026-11-17']);
    expect(r.places).toBe(2);
    expect(r.lines).toEqual([
      { userId: 'a', ranks: [1, 2], points: [100, 30] },
      { userId: 'b', ranks: [2, 1], points: [20, 60] },
    ]);
  });

  it('someone who skips a day drops below everyone who posted, and keeps the earlier order among skippers', () => {
    const scores = [
      s('a', 'wordle', '2026-11-16', 90), s('b', 'wordle', '2026-11-16', 80), s('c', 'wordle', '2026-11-16', 70),
      s('c', 'wordle', '2026-11-17', 10), // only c posts Tuesday, badly
    ];
    const r = dailyRankRace(scores, ['a', 'b', 'c'], games, '2026-11-16', '2026-11-16', '2026-11-17');
    expect(r.lines.map((l) => [l.userId, l.ranks[1], l.points[1]])).toEqual([['a', 2, null], ['b', 3, null], ['c', 1, 10]]);
  });

  it('leaves off members who never posted, but keeps someone who only posted before the range', () => {
    const scores = [s('a', 'wordle', '2026-11-16', 50), s('c', 'wordle', '2026-11-02', 99)];
    const r = dailyRankRace(scores, ['c', 'a', 'b'], games, '2026-11-01', '2026-11-16', '2026-11-16');
    expect(r.lines.map((l) => [l.userId, l.ranks[0]])).toEqual([['c', 2], ['a', 1]]);
    expect(r.places).toBe(2);
  });

  it('its last day matches the Home tile’s place, even when a non-poster this week sits above you', () => {
    const ids = ['a', 'b', 'c', 'never'];
    const scores = [
      s('a', 'wordle', '2026-11-10', 90), s('b', 'wordle', '2026-11-10', 80), s('c', 'wordle', '2026-11-10', 70),
      s('c', 'wordle', '2026-11-17', 40), // a and b skip the whole range; a still sits above b
    ];
    const r = dailyRankRace(scores, ids, games, '2026-11-01', '2026-11-16', '2026-11-18');
    const home = carriedPlaces(scores, ids, games, '2026-11-01', '2026-11-18', addDays);
    for (const l of r.lines) expect(l.ranks[l.ranks.length - 1]).toBe(home.today.get(l.userId));
  });
});
