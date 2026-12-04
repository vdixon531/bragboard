import type { Score } from './types';

export interface Ranked { score: Score; rank: number }

/** Rank one game on one day. Points are already "higher is better" for every game. Ties share a rank. */
export function rankBoard(scores: Score[]): Ranked[] {
  const sorted = [...scores].sort((a, b) => b.points - a.points || a.created_at.localeCompare(b.created_at));
  const out: Ranked[] = [];
  sorted.forEach((s, i) => {
    const rank = i > 0 && s.points === sorted[i - 1].points ? out[i - 1].rank : i + 1;
    out.push({ score: s, rank });
  });
  return out;
}

/** gameId -> ranked board for one day */
export function dayBoards(scores: Score[], games: string[], day: string): Record<string, Ranked[]> {
  const out: Record<string, Ranked[]> = {};
  for (const g of games) out[g] = rankBoard(scores.filter((s) => s.day === day && s.game_id === g));
  return out;
}

export interface Standing {
  userId: string;
  total: number;
  played: number;
  wins: number;
  podiums: number;
  avg: number;
  rank: number;
}

/** Totals over a date range. A win = 1st place in a game-day that at least two people played. */
export function standings(scores: Score[], memberIds: string[], games: string[], from: string, to: string): Standing[] {
  const inRange = scores.filter((s) => s.day >= from && s.day <= to && games.includes(s.game_id));
  const map = new Map<string, Standing>(
    memberIds.map((id) => [id, { userId: id, total: 0, played: 0, wins: 0, podiums: 0, avg: 0, rank: 0 }]),
  );

  const groups = new Map<string, Score[]>();
  for (const s of inRange) {
    const k = `${s.day}|${s.game_id}`;
    groups.set(k, [...(groups.get(k) ?? []), s]);
  }
  for (const group of groups.values()) {
    const board = rankBoard(group);
    for (const { score, rank } of board) {
      const st = map.get(score.user_id);
      if (!st) continue;
      st.total += score.points;
      st.played += 1;
      if (board.length >= 2 && rank === 1) st.wins += 1;
      if (board.length >= 2 && rank <= 3) st.podiums += 1;
    }
  }
  const list = [...map.values()].map((s) => ({ ...s, total: Math.round(s.total), avg: s.played ? Math.round(s.total / s.played) : 0 }));
  list.sort((a, b) => b.total - a.total || b.wins - a.wins || b.avg - a.avg);
  list.forEach((s, i) => {
    s.rank = i > 0 && s.total === list[i - 1].total && s.wins === list[i - 1].wins ? list[i - 1].rank : i + 1;
  });
  return list;
}

/** How far back (days before today) the carried-over daily order starts, for Home and the Week / Month chart. */
export const PLACE_HISTORY_DAYS = 60;

export interface CarriedDay {
  day: string;
  /** Everyone, best first, at the end of this day. */
  order: string[];
  /** Points each person scored that day; people who didn't post are missing. */
  points: Map<string, number>;
}

/**
 * Daily places that carry over: everyone who has posted on a day ranks above everyone who hasn't
 * (by that day's own points, ties keeping the earlier order), and people who haven't posted keep the
 * previous day's order. Starts from `memberIds` in the order given (join order) on `from`.
 * Returns one entry per day from `from` to `to`. Shared by the Home tiles and the Week / Month chart.
 */
export function carriedDays(
  scores: Score[], memberIds: string[], games: string[], from: string, to: string,
  addDays: (s: string, n: number) => string,
): CarriedDay[] {
  const members = new Set(memberIds);
  const totals = new Map<string, Map<string, number>>(); // day -> user -> points
  for (const s of scores) {
    if (!members.has(s.user_id) || !games.includes(s.game_id) || s.day < from || s.day > to) continue;
    const day = totals.get(s.day) ?? new Map<string, number>();
    day.set(s.user_id, (day.get(s.user_id) ?? 0) + s.points);
    totals.set(s.day, day);
  }
  const out: CarriedDay[] = [];
  let order = [...memberIds];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const day = totals.get(d) ?? new Map<string, number>();
    const posted = order.filter((u) => day.has(u)).sort((a, b) => day.get(b)! - day.get(a)!); // stable: ties keep order
    order = [...posted, ...order.filter((u) => !day.has(u))];
    out.push({ day: d, order, points: day });
  }
  return out;
}

/** Each member's carried-over place (1 = top) on `to` and the day before. See carriedDays. */
export function carriedPlaces(
  scores: Score[], memberIds: string[], games: string[], from: string, to: string,
  addDays: (s: string, n: number) => string,
): { today: Map<string, number>; yesterday: Map<string, number> } {
  const days = carriedDays(scores, memberIds, games, from, to, addDays);
  const order = days[days.length - 1]?.order ?? memberIds;
  const prev = days[days.length - 2]?.order ?? memberIds;
  const places = (list: string[]) => new Map(list.map((u, i) => [u, i + 1]));
  return { today: places(order), yesterday: places(prev) };
}

/** Consecutive days (ending today or yesterday) with at least one posted score. */
export function currentStreak(days: Set<string>, todayStr: string, addDays: (s: string, n: number) => string): number {
  let d = days.has(todayStr) ? todayStr : addDays(todayStr, -1);
  let n = 0;
  while (days.has(d)) { n++; d = addDays(d, -1); }
  return n;
}
