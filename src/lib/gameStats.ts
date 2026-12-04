import { getGame } from '@shared/games';
import type { Score } from './types';
import { rankBoard, type Ranked } from './standings';

/** Plays of a game needed before someone counts for "Best average" or gets an average rank. */
export const MIN_PLAYS = 5;

export interface GameStats {
  /** Best average among players with MIN_PLAYS+ plays. */
  bestAvg?: { userId: string; avg: number };
  /** Best single score; on a tie, whoever got it first. */
  record?: Score;
  /** Most daily wins (1st on a day 2+ people played); on a tie, whoever reached that count first. */
  mostWins?: { userId: string; wins: number };
  me: {
    played: number;
    avg?: number;
    best?: Score;
    /** Rank by average among players with MIN_PLAYS+ plays (ties share). Missing until you have MIN_PLAYS. */
    rank?: number;
  };
}

/**
 * All-time stats for one game in a league. Averages use the game's own units (guesses, seconds,
 * points…) over the times someone actually played, so skipped days don't count. A failed guess
 * game already scores 7 and a failed Connections 4, so those count as such.
 */
export function gameStats(scores: Score[], memberIds: string[], gameId: string, me: string): GameStats {
  const members = new Set(memberIds);
  const mine = scores.filter((s) => s.game_id === gameId && members.has(s.user_id));
  const lowerIsBetter = getGame(gameId)?.lowerIsBetter ?? false;
  const byTime = (a: Score, b: Score) => a.day.localeCompare(b.day) || a.created_at.localeCompare(b.created_at);

  const plays = new Map<string, Score[]>();
  for (const s of mine) plays.set(s.user_id, [...(plays.get(s.user_id) ?? []), s]);
  const avgs = [...plays].map(([userId, list]) => ({
    userId, played: list.length, avg: list.reduce((t, s) => t + s.score, 0) / list.length,
  }));
  const ranked = avgs.filter((a) => a.played >= MIN_PLAYS).sort((a, b) => (lowerIsBetter ? a.avg - b.avg : b.avg - a.avg));
  const rankOf = (userId: string) => {
    const i = ranked.findIndex((a) => a.userId === userId);
    if (i < 0) return undefined;
    return ranked.findIndex((a) => a.avg === ranked[i].avg) + 1; // ties share a rank
  };

  // Best single score by league points (higher is always better), earliest first on a tie.
  const bestOf = (list: Score[]) => [...list].sort(byTime).reduce<Score | undefined>((best, s) => (!best || s.points > best.points ? s : best), undefined);

  // Daily wins, remembering when each person reached each count.
  const wins = new Map<string, { n: number; reached: string }>();
  const days = [...new Set(mine.map((s) => s.day))].sort();
  for (const day of days) {
    const board = rankBoard(mine.filter((s) => s.day === day));
    if (board.length < 2) continue;
    for (const { score, rank } of board) {
      if (rank !== 1) continue;
      const w = wins.get(score.user_id) ?? { n: 0, reached: '' };
      wins.set(score.user_id, { n: w.n + 1, reached: day });
    }
  }
  const topWins = [...wins].sort((a, b) => b[1].n - a[1].n || a[1].reached.localeCompare(b[1].reached))[0];

  const myPlays = plays.get(me) ?? [];
  const myAvg = avgs.find((a) => a.userId === me);
  const top = ranked[0];
  return {
    bestAvg: top && { userId: top.userId, avg: top.avg },
    record: bestOf(mine),
    mostWins: topWins && { userId: topWins[0], wins: topWins[1].n },
    me: { played: myPlays.length, avg: myAvg?.avg, best: bestOf(myPlays), rank: rankOf(me) },
  };
}

/** An average in the game's own units: 3.4 guesses, 0:48 for the Mini, 1,609 for big-number games. */
export function formatAvg(gameId: string, v: number): string {
  if (gameId === 'mini') return `${Math.floor(v / 60)}:${String(Math.round(v % 60)).padStart(2, '0')}`;
  if (v >= 100) return Math.round(v).toLocaleString('en-US') + (gameId === 'plane' ? ' m' : '');
  return v.toFixed(1);
}

export const ordinal = (n: number) => {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th';
  return `${n}${s}`;
};

/** Most player rows a game card's front shows; anyone beyond goes into a "+N" line. */
export const CARD_ROWS = 6;

export interface CardFront {
  /** Rows in order: people who've posted (with their place), then people who haven't. */
  rows: { userId: string; ranked?: Ranked }[];
  /** Everyone left off, for the "+N" line. */
  hidden: { userId: string; posted: boolean }[];
  /** Row slots every card in this league reserves (rows, plus one for the "+N" line), so all cards match. */
  slots: number;
}

/**
 * What a game card's front lists today: the whole league, posters first in rank order, then everyone
 * else in join order. Capped at CARD_ROWS; if `me` would be cut, my row takes the last place so I always
 * see myself.
 */
export function cardFront(board: Ranked[], memberIds: string[], me: string): CardFront {
  const posted = new Set(board.map((r) => r.score.user_id));
  const all = [
    ...board.map((r) => ({ userId: r.score.user_id, ranked: r as Ranked | undefined })),
    ...memberIds.filter((u) => !posted.has(u)).map((userId) => ({ userId, ranked: undefined as Ranked | undefined })),
  ];
  const over = all.length > CARD_ROWS;
  let rows = all.slice(0, CARD_ROWS);
  if (over && !rows.some((r) => r.userId === me)) {
    const mine = all.find((r) => r.userId === me);
    if (mine) rows = [...rows.slice(0, CARD_ROWS - 1), mine];
  }
  const shown = new Set(rows.map((r) => r.userId));
  const hidden = all.filter((r) => !shown.has(r.userId)).map((r) => ({ userId: r.userId, posted: Boolean(r.ranked) }));
  const n = memberIds.length;
  return { rows, hidden, slots: Math.min(n, CARD_ROWS) + (n > CARD_ROWS ? 1 : 0) };
}
