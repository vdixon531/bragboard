import { describe, expect, it } from 'vitest';
import { leagueAwards, crownHolder, scoreAwardKeys, AWARDS } from '../src/lib/awards';
import { carriedPlaces } from '../src/lib/standings';
import { addDays } from '../src/lib/dates';
import type { Score } from '../src/lib/types';

let nextId = 1;
const sc = (user_id: string, day: string, points: number, extra: Partial<Score> = {}): Score => ({
  id: nextId++, user_id, game_id: 'maptap', day, score: points * 10, points, display: '', failed: false,
  puzzle: null, meta: {}, source: 'app', created_at: `${day}T12:00:00Z`, ...extra,
});
/** Scores for consecutive days starting at `from`: each entry is that day's points per user. */
const days = (from: string, perDay: Record<string, number>[], game = 'maptap') =>
  perDay.flatMap((pts, i) => Object.entries(pts).map(([u, p]) => sc(u, addDays(from, i), p, { game_id: game })));
const keys = <T extends { key: string }>(a: T[], key: string) => a.filter((x) => x.key === key);

describe('awards that were removed', () => {
  it('no longer exist anywhere', () => {
    for (const k of ['early', 'owl', 'birdie', 'streak3', 'bricked']) expect(AWARDS[k]).toBeUndefined();
  });
  it('Wordle in two or X/6 earns nothing on its own', () => {
    expect(scoreAwardKeys(sc('a', '2026-11-01', 90, { game_id: 'wordle', score: 2 }))).toEqual([]);
    expect(scoreAwardKeys(sc('a', '2026-11-01', 0, { game_id: 'wordle', score: 7, failed: true }))).toEqual([]);
  });
});

describe('the crown', () => {
  it('goes to the first person to win three days running, and nobody before that', () => {
    const s = days('2026-11-02', [{ a: 90, b: 50 }, { a: 90, b: 50 }]);
    expect(crownHolder(leagueAwards(s, ['a', 'b'], ['maptap'], '2026-11-30'))).toBeUndefined();
    const s3 = days('2026-11-02', [{ a: 90, b: 50 }, { a: 90, b: 50 }, { a: 90, b: 50 }]);
    const aw = leagueAwards(s3, ['a', 'b'], ['maptap'], '2026-11-30');
    expect(crownHolder(aw)).toBe('a');
    expect(keys(aw, 'crown')).toHaveLength(1);
  });

  it('stays put while the holder keeps winning, then passes to the next three-in-a-row', () => {
    const s = days('2026-11-02', [
      { a: 90, b: 50 }, { a: 90, b: 50 }, { a: 90, b: 50 }, { a: 90, b: 50 }, // a takes it, keeps winning
      { a: 10, b: 50 }, { a: 10, b: 50 }, { a: 10, b: 50 },                  // b takes it
    ]);
    const aw = leagueAwards(s, ['a', 'b'], ['maptap'], '2026-11-30');
    expect(keys(aw, 'crown').map((x) => [x.userId, x.day])).toEqual([['b', '2026-11-08'], ['a', '2026-11-04']]);
    expect(crownHolder(aw)).toBe('b');
  });

  it('a tie or a skipped day breaks the run', () => {
    const tie = days('2026-11-02', [{ a: 90, b: 50 }, { a: 90, b: 90 }, { a: 90, b: 50 }, { a: 90, b: 50 }]);
    expect(crownHolder(leagueAwards(tie, ['a', 'b'], ['maptap'], '2026-11-30'))).toBeUndefined();
    const gap = [...days('2026-11-02', [{ a: 90, b: 50 }, { a: 90, b: 50 }]), ...days('2026-11-05', [{ a: 90, b: 50 }])];
    expect(crownHolder(leagueAwards(gap, ['a', 'b'], ['maptap'], '2026-11-30'))).toBeUndefined();
  });

  it('a day with only one person posting is not a win', () => {
    const s = days('2026-11-02', [{ a: 90, b: 50 }, { a: 90 }, { a: 90, b: 50 }]);
    expect(crownHolder(leagueAwards(s, ['a', 'b'], ['maptap'], '2026-11-30'))).toBeUndefined();
  });
});

describe('the Wooden Spoon', () => {
  // Mon 2026-11-02 and Mon 2026-11-09 start two finished weeks. Each player plays 5 days a week.
  const week = (from: string, a: number, b: number, c: number) =>
    days(from, Array.from({ length: 5 }, () => ({ a, b, c })));

  it('goes to whoever is bottom two finished weeks running', () => {
    const s = [...week('2026-11-02', 90, 60, 20), ...week('2026-11-09', 90, 60, 20)];
    const aw = leagueAwards(s, ['a', 'b', 'c'], ['maptap'], '2026-11-30');
    expect(keys(aw, 'spoon').map((x) => [x.userId, x.day])).toEqual([['c', '2026-11-15']]);
  });

  it('not for one bad week, and not for someone who barely played', () => {
    const one = [...week('2026-11-02', 90, 60, 20), ...week('2026-11-09', 90, 20, 60)];
    expect(keys(leagueAwards(one, ['a', 'b', 'c'], ['maptap'], '2026-11-30'), 'spoon')).toHaveLength(0);
    // d plays 2 days each week with tiny scores: too few days to count as bottom.
    const d = [...days('2026-11-02', [{ d: 1 }, { d: 1 }]), ...days('2026-11-09', [{ d: 1 }, { d: 1 }])];
    const s = [...week('2026-11-02', 90, 60, 20), ...week('2026-11-09', 90, 60, 20), ...d];
    expect(keys(leagueAwards(s, ['a', 'b', 'c', 'd'], ['maptap'], '2026-11-30'), 'spoon').map((x) => x.userId)).toEqual(['c']);
  });

  it('nothing for the week still in progress', () => {
    const s = [...week('2026-11-23', 90, 60, 20), ...week('2026-11-30', 90, 60, 20)];
    expect(keys(leagueAwards(s, ['a', 'b', 'c'], ['maptap'], '2026-12-01'), 'spoon')).toHaveLength(0);
  });
});

describe('the Participation Trophy', () => {
  it('goes to the bottom of a finished month among people who played 15+ days', () => {
    const oct = days('2026-10-01', Array.from({ length: 20 }, () => ({ a: 90, b: 30 })));
    const aw = leagueAwards(oct, ['a', 'b'], ['maptap'], '2026-11-15');
    expect(keys(aw, 'participation').map((x) => [x.userId, x.day])).toEqual([['b', '2026-10-31']]);
  });
  it('not for the current month or for 14 days played', () => {
    const nov = days('2026-11-01', Array.from({ length: 20 }, () => ({ a: 90, b: 30 })));
    expect(keys(leagueAwards(nov, ['a', 'b'], ['maptap'], '2026-11-25'), 'participation')).toHaveLength(0);
    const short = days('2026-10-01', Array.from({ length: 14 }, () => ({ a: 90, b: 30 })));
    expect(keys(leagueAwards(short, ['a', 'b'], ['maptap'], '2026-11-15'), 'participation')).toHaveLength(0);
  });
});

describe('lifetime fail milestones', () => {
  const fails = (game: string, n: number) => Array.from({ length: n }, (_, i) =>
    sc('a', addDays('2026-01-01', i), 0, { game_id: game, failed: true, score: 7 }));

  it('Master Mason on the 10th and 20th failed Wordle', () => {
    const aw = leagueAwards(fails('wordle', 21), ['a'], ['wordle'], '2026-12-01');
    expect(keys(aw, 'mason').map((x) => x.day).sort()).toEqual(['2026-01-10', '2026-01-20']);
  });
  it('Disconnected and Never Seen a Movie at 20, not before', () => {
    expect(keys(leagueAwards(fails('connections', 19), ['a'], ['connections'], '2026-12-01'), 'disconnected')).toHaveLength(0);
    expect(keys(leagueAwards(fails('connections', 20), ['a'], ['connections'], '2026-12-01'), 'disconnected')).toHaveLength(1);
    expect(keys(leagueAwards(fails('framed', 40), ['a'], ['framed'], '2026-12-01'), 'nomovie')).toHaveLength(2);
  });
});

describe('single bad scores', () => {
  it('earn their sarcastic awards', () => {
    expect(scoreAwardKeys(sc('a', 'd', 45, { game_id: 'maptap', score: 450 }))).toEqual(['lostatsea']);
    expect(scoreAwardKeys(sc('a', 'd', 5, { game_id: 'globle', score: 22 }))).toEqual(['scenic']);
    expect(scoreAwardKeys(sc('a', 'd', 15, { game_id: 'yeastimate', score: 500 }))).toEqual(['burnt']);
    expect(scoreAwardKeys(sc('a', 'd', 20, { game_id: 'krillion', score: 140 }))).toEqual(['kiddie']);
  });
});

describe('carriedPlaces', () => {
  const run = (s: Score[], to: string) => carriedPlaces(s, ['me', 'b', 'c', 'd', 'e'], ['maptap'], '2026-11-01', to, addDays);

  it('keeps yesterday’s order at midnight, before anyone posts', () => {
    const s = days('2026-11-01', [{ me: 90, b: 80, c: 70, d: 60, e: 50 }]);
    const p = run(s, '2026-11-02');
    expect(p.today.get('me')).toBe(1);
    expect(p.yesterday.get('me')).toBe(1);
  });

  it('anyone who posts moves above those who haven’t, and non-posters keep their order', () => {
    const s = [
      ...days('2026-11-01', [{ me: 90, b: 80, c: 70, d: 60, e: 50 }]),
      ...days('2026-11-02', [{ b: 10, c: 5, e: 1 }]), // three others post today, badly
    ];
    const p = run(s, '2026-11-02');
    expect(p.today.get('me')).toBe(4);  // above d, who was below me yesterday
    expect(p.today.get('d')).toBe(5);
    expect(p.yesterday.get('me')).toBe(1);
  });

  it('someone who skipped yesterday carries the day before’s place', () => {
    const s = [
      ...days('2026-11-01', [{ me: 50, b: 90 }]),
      ...days('2026-11-02', [{ me: 90 }]), // b skips, me posts: me goes above b
    ];
    const p = run(s, '2026-11-03');
    expect(p.today.get('me')).toBe(1);
    expect(p.today.get('b')).toBe(2);
  });
});
