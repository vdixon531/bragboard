import type { Score } from './types';
import { addDays, weekStart } from './dates';
import { carriedDays } from './standings';

export type Bucket = 'day' | 'week';

export interface RaceLine { userId: string; values: number[] }
/** `cumulative`: each value is the running total so far; otherwise it's just that day's (or week's) points. */
export interface Race { xs: string[]; bucket: Bucket; cumulative: boolean; lines: RaceLine[] }

/**
 * Points per player, for the line graph: running totals when `cumulative`, otherwise each day's (or
 * week's) points on their own, with 0 where someone didn't post.
 * x points run from `from` to `to` (inclusive), one per day or one per week (keyed by the week's Monday).
 * Players with no scores in the range are left off.
 */
export function pointsRace(
  scores: Score[], memberIds: string[], games: string[], from: string, to: string, bucket: Bucket, cumulative = true,
): Race {
  const members = new Set(memberIds);
  const inRange = scores.filter((s) => s.day >= from && s.day <= to && games.includes(s.game_id) && members.has(s.user_id));

  const key = (day: string) => (bucket === 'week' ? weekStart(day) : day);
  const xs: string[] = [];
  const step = bucket === 'week' ? 7 : 1;
  for (let d = key(from); d <= to; d = addDays(d, step)) xs.push(d);
  const index = new Map(xs.map((x, i) => [x, i]));

  const perBucket = new Map<string, number[]>();
  for (const s of inRange) {
    const i = index.get(key(s.day));
    if (i === undefined) continue;
    let arr = perBucket.get(s.user_id);
    if (!arr) { arr = new Array(xs.length).fill(0); perBucket.set(s.user_id, arr); }
    arr[i] += s.points;
  }

  const lines: RaceLine[] = memberIds.filter((id) => perBucket.has(id)).map((userId) => {
    let run = 0;
    return { userId, values: perBucket.get(userId)!.map((v) => Math.round(cumulative ? (run += v) : v)) };
  });
  return { xs, bucket, cumulative, lines };
}

/** First day any member scored in these games, or null. Used as the start of the all-time graph. */
export function firstScoreDay(scores: Score[], memberIds: string[], games: string[]): string | null {
  const members = new Set(memberIds);
  let first: string | null = null;
  for (const s of scores) {
    if (!members.has(s.user_id) || !games.includes(s.game_id)) continue;
    if (first === null || s.day < first) first = s.day;
  }
  return first;
}

export interface RankLine {
  userId: string;
  /** 1-based place on each day. */
  ranks: number[];
  /** Points scored that day, or null if they didn't post. */
  points: (number | null)[];
}
export interface RankRace { xs: string[]; places: number; lines: RankLine[] }

/**
 * Daily rankings for the Week / Month bump chart: each day ranks people by that day's points alone
 * (not a running total). Anyone who posted that day ranks above anyone who didn't, and people who
 * didn't post keep the previous day's order, so the last point matches the place on the Home tile.
 * The order is worked out from `historyFrom` so the first day shown already carries over.
 * Everyone who posted at least once since `historyFrom` is shown. People who never posted are left off;
 * they always sit below everyone who has, so leaving them off doesn't change anyone's place.
 */
export function dailyRankRace(
  scores: Score[], memberIds: string[], games: string[], historyFrom: string, from: string, to: string,
): RankRace {
  const all = carriedDays(scores, memberIds, games, historyFrom < from ? historyFrom : from, to, addDays);
  const shown = memberIds.filter((u) => all.some((d) => d.points.has(u)));
  const days = all.filter((d) => d.day >= from);
  const lines: RankLine[] = shown.map((userId) => ({ userId, ranks: [], points: [] }));
  for (const d of days) {
    const order = d.order.filter((u) => shown.includes(u));
    for (const l of lines) {
      l.ranks.push(order.indexOf(l.userId) + 1);
      l.points.push(d.points.has(l.userId) ? Math.round(d.points.get(l.userId)!) : null);
    }
  }
  return { xs: days.map((d) => d.day), places: shown.length, lines };
}

/**
 * Y axis for the points graph: gridlines a round gap apart (1, 2, 2.5 or 5 × a power of ten), with the
 * top at the first gridline above the highest value plus a little headroom. Of the gaps giving 3 to 6
 * steps, the one with the lowest top wins, then the fewest gridlines.
 * 5,400 → top 6,000 (every 2,000); 15,000 → 20,000 (every 5,000); 1,930 → 2,500 (every 500).
 */
export function pointsAxis(max: number): { top: number; ticks: number[] } {
  if (!(max > 0)) return { top: 10, ticks: [0, 5, 10] };
  const want = max * 1.04;
  const base = Math.floor(Math.log10(want / 6));
  let best: { top: number; step: number } | undefined;
  for (let k = base; k <= base + 1; k++) {
    for (const m of [1, 2, 2.5, 5]) {
      const step = m * 10 ** k;
      const top = Math.ceil(want / step) * step;
      const steps = Math.round(top / step);
      if (steps < 3 || steps > 6) continue;
      if (!best || top < best.top || (top === best.top && step > best.step)) best = { top, step };
    }
  }
  const { top, step } = best ?? { top: want, step: want / 4 };
  const ticks: number[] = [];
  for (let t = 0; t <= top + step / 2; t += step) ticks.push(Math.round(t));
  return { top, ticks };
}
