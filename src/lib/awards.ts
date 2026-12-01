import type { Score } from './types';
import { rankBoard } from './standings';
import { addDays, monthStart, weekStart } from './dates';

export interface AwardInfo { emoji: string; title: string; desc: string; tone: 'gold' | 'fun' | 'fire' | 'shame' }
export interface Award { id: string; key: string; userId: string; day: string; gameId?: string }

// Awards are worked out from scores every time they're shown, never stored. Removing one here
// removes it from every league and profile.
export const AWARDS: Record<string, AwardInfo> = {
  crown:        { emoji: '👑', title: 'Took the Crown', desc: 'Won the day three days running', tone: 'gold' },
  sweep:        { emoji: '🧹', title: 'Clean Sweep', desc: 'Won every game on the card', tone: 'gold' },
  mvp:          { emoji: '🏆', title: 'Player of the Week', desc: 'Top of the weekly table', tone: 'gold' },
  ace:          { emoji: '🎯', title: 'First Try', desc: 'Solved it on guess one', tone: 'gold' },
  purple:       { emoji: '💜', title: 'Purple Reign', desc: 'Perfect Connections, purple first', tone: 'gold' },
  flawless:     { emoji: '🧩', title: 'Flawless Grid', desc: 'Connections with zero mistakes', tone: 'fun' },
  nohints:      { emoji: '🧵', title: 'No Hints Needed', desc: 'Strands without a single hint', tone: 'fun' },
  globetrotter: { emoji: '🌍', title: 'Globetrotter', desc: 'MapTap 900+', tone: 'fun' },
  atlas:        { emoji: '🧠', title: 'Atlas Brain', desc: 'MapTap 950+', tone: 'gold' },
  krill:        { emoji: '🦐', title: 'One in a Krillion', desc: 'Krillion 600+ points (6,000m deep)', tone: 'gold' },
  speed:        { emoji: '⚡', title: 'Speed Demon', desc: 'The Mini in under 30 seconds', tone: 'fun' },
  timelord:     { emoji: '⏳', title: 'Time Lord', desc: 'TimeGuessr 45,000+', tone: 'gold' },
  bullseye:     { emoji: '🌐', title: 'Bullseye Planet', desc: 'Globle in two or fewer', tone: 'fun' },
  proof:        { emoji: '🍞', title: 'Proof Positive', desc: 'Near-perfect Yeastimate', tone: 'fun' },
  topgun:       { emoji: '🛩️', title: 'Top Gun', desc: 'Plain Game 9,000m+', tone: 'fun' },
  streak7:      { emoji: '🔥', title: 'Week Warrior', desc: 'Seven-day posting streak', tone: 'fire' },
  streak30:     { emoji: '☄️', title: 'Monthly Menace', desc: '30-day posting streak', tone: 'fire' },
  streak100:    { emoji: '💯', title: 'Centurion', desc: '100-day posting streak', tone: 'fire' },
  // The other kind of award.
  lostatsea:    { emoji: '🧭', title: 'Lost at Sea', desc: 'MapTap under 500. Was the map upside down?', tone: 'shame' },
  scenic:       { emoji: '🐢', title: 'Scenic Route', desc: 'Globle in 20+ guesses. Saw the whole world, though.', tone: 'shame' },
  burnt:        { emoji: '🔥', title: 'Burnt Toast', desc: 'Yeastimate under 20%. Smoke alarm’s going off.', tone: 'shame' },
  kiddie:       { emoji: '🫧', title: 'Kiddie Pool', desc: 'Krillion under 150. Floaties on.', tone: 'shame' },
  mason:        { emoji: '🧱', title: 'Master Mason', desc: 'Another 10 failed Wordles. Laying bricks professionally.', tone: 'shame' },
  disconnected: { emoji: '🔌', title: 'Disconnected', desc: 'Another 20 failed Connections. Have you tried turning it off and on?', tone: 'shame' },
  nomovie:      { emoji: '🍿', title: 'Never Seen a Movie', desc: 'Another 20 failed Framed. Netflix account dormant.', tone: 'shame' },
  spoon:        { emoji: '🥄', title: 'Wooden Spoon', desc: 'Bottom of the table two weeks running', tone: 'shame' },
  participation:{ emoji: '🏅', title: 'Participation Trophy', desc: 'Last for the whole month. But you showed up!', tone: 'shame' },
};

/** Awards earned by one score on its own, no league needed. Shown straight after posting too. */
export function scoreAwardKeys(s: Score): string[] {
  const m = s.meta ?? {};
  switch (s.game_id) {
    case 'wordle':
    case 'worldle':
    case 'framed':
      return !s.failed && s.score === 1 ? ['ace'] : [];
    case 'connections':
      if (s.failed || s.score !== 0) return [];
      return m.purpleFirst ? ['purple'] : ['flawless'];
    case 'strands': return s.score === 0 ? ['nohints'] : [];
    case 'maptap': return s.score >= 950 ? ['atlas'] : s.score >= 900 ? ['globetrotter'] : s.score < 500 ? ['lostatsea'] : [];
    case 'krillion': return s.score >= 600 ? ['krill'] : s.score < 150 ? ['kiddie'] : [];
    case 'mini': return s.score < 30 ? ['speed'] : [];
    case 'timeguessr': return s.score >= 45000 ? ['timelord'] : [];
    case 'globle': return s.score <= 2 ? ['bullseye'] : s.score >= 20 ? ['scenic'] : [];
    case 'yeastimate': return s.points >= 90 ? ['proof'] : s.points < 20 ? ['burnt'] : [];
    case 'plane': return s.points >= 90 ? ['topgun'] : [];
    default: return [];
  }
}

const STREAK_MILESTONES: [number, string][] = [[7, 'streak7'], [30, 'streak30'], [100, 'streak100']];
/** Lifetime fail counts: an award at every multiple of `every` failures in that game. */
const FAIL_MILESTONES: { game: string; every: number; key: string }[] = [
  { game: 'wordle', every: 10, key: 'mason' },
  { game: 'connections', every: 20, key: 'disconnected' },
  { game: 'framed', every: 20, key: 'nomovie' },
];
const CROWN_RUN = 3;          // daily wins in a row to take the crown
const SPOON_WEEKS = 2;        // weeks in a row at the bottom for the Wooden Spoon
const SPOON_MIN_DAYS = 4;     // days played in a week to count for the weekly table's bottom
const TROPHY_MIN_DAYS = 15;   // days played in a month to count for the monthly table's bottom

const sumBy = (list: Score[]) => {
  const totals = new Map<string, number>();
  for (const s of list) totals.set(s.user_id, (totals.get(s.user_id) ?? 0) + s.points);
  return totals;
};
/** The one player with the lowest total, or undefined if nobody qualifies or it's a tie. */
const soleLast = (totals: Map<string, number>, eligible: string[]) => {
  if (eligible.length < 2) return undefined;
  const worst = Math.min(...eligible.map((u) => totals.get(u) ?? 0));
  const losers = eligible.filter((u) => (totals.get(u) ?? 0) === worst);
  return losers.length === 1 ? losers[0] : undefined;
};
const nextMonth = (m: string) => {
  const [y, mo] = m.split('-').map(Number);
  return mo === 12 ? `${y + 1}-01-01` : `${y}-${String(mo + 1).padStart(2, '0')}-01`;
};

/** Every award the league has earned in these scores, newest first. */
export function leagueAwards(scores: Score[], memberIds: string[], games: string[], todayStr: string): Award[] {
  const members = new Set(memberIds);
  const mine = scores.filter((s) => members.has(s.user_id) && games.includes(s.game_id));
  const out: Award[] = [];
  const push = (key: string, userId: string, day: string, gameId?: string) =>
    out.push({ id: `${key}|${userId}|${day}|${gameId ?? ''}`, key, userId, day, gameId });

  for (const s of mine) for (const k of scoreAwardKeys(s)) push(k, s.user_id, s.day, s.game_id);

  const byDay = new Map<string, Score[]>();
  for (const s of mine) byDay.set(s.day, [...(byDay.get(s.day) ?? []), s]);
  const days = [...byDay.keys()].sort();

  // Clean Sweep: 1st in every game played by 2+ people that day (needs 2+ such games).
  for (const day of days) {
    const list = byDay.get(day)!;
    const contested = games.map((g) => rankBoard(list.filter((s) => s.game_id === g))).filter((b) => b.length >= 2);
    if (contested.length < 2) continue;
    for (const u of new Set(list.map((s) => s.user_id))) {
      if (contested.every((b) => b.some((r) => r.rank === 1 && r.score.user_id === u))) push('sweep', u, day);
    }
  }

  // The crown: one per league. It passes to whoever most recently won the day three days running.
  // A day's winner has the sole top total with 2+ people posting; a tie, or a day like that missing, breaks the run.
  let holder: string | undefined;
  let run = { user: '', len: 0, last: '' };
  for (const day of days) {
    const totals = sumBy(byDay.get(day)!);
    const best = Math.max(...totals.values());
    const top = [...totals].filter(([, t]) => t === best).map(([u]) => u);
    const winner = totals.size >= 2 && top.length === 1 ? top[0] : undefined;
    if (!winner) { run = { user: '', len: 0, last: day }; continue; }
    const continues = run.user === winner && run.last && addDays(run.last, 1) === day;
    run = { user: winner, len: continues ? run.len + 1 : 1, last: day };
    if (run.len === CROWN_RUN && holder !== winner) { holder = winner; push('crown', winner, day); }
  }

  // Posting streaks, awarded on the day the milestone was hit.
  for (const u of memberIds) {
    const played = [...new Set(mine.filter((s) => s.user_id === u).map((s) => s.day))].sort();
    let n = 0, prev = '';
    for (const d of played) {
      n = prev && addDays(prev, 1) === d ? n + 1 : 1;
      prev = d;
      for (const [len, key] of STREAK_MILESTONES) if (n === len) push(key, u, d);
    }
  }

  // Lifetime failures, awarded on the day of each milestone.
  for (const { game, every, key } of FAIL_MILESTONES) {
    if (!games.includes(game)) continue;
    for (const u of memberIds) {
      const fails = mine.filter((s) => s.user_id === u && s.game_id === game && s.failed).sort((a, b) => a.day.localeCompare(b.day));
      fails.forEach((s, i) => { if ((i + 1) % every === 0) push(key, u, s.day, game); });
    }
  }

  // Finished weeks: Player of the Week, and the Wooden Spoon for the bottom two weeks running.
  const thisWeek = weekStart(todayStr);
  const weeks = [...new Set(mine.map((s) => weekStart(s.day)))].filter((w) => w < thisWeek).sort();
  let spoon = { user: '', len: 0, week: '' };
  for (const w of weeks) {
    const list = mine.filter((s) => s.day >= w && s.day <= addDays(w, 6));
    const totals = sumBy(list);
    if (totals.size >= 2) {
      const best = Math.max(...totals.values());
      for (const [u, t] of totals) if (t === best) push('mvp', u, addDays(w, 6));
    }
    const eligible = [...totals.keys()].filter((u) => new Set(list.filter((s) => s.user_id === u).map((s) => s.day)).size >= SPOON_MIN_DAYS);
    const last = soleLast(totals, eligible);
    const continues = last && spoon.user === last && addDays(spoon.week, 7) === w;
    spoon = last ? { user: last, len: continues ? spoon.len + 1 : 1, week: w } : { user: '', len: 0, week: w };
    if (last && spoon.len % SPOON_WEEKS === 0) push('spoon', last, addDays(w, 6));
  }

  // Finished months: the Participation Trophy for the bottom of the monthly table.
  const thisMonth = monthStart(todayStr);
  for (const m of [...new Set(mine.map((s) => monthStart(s.day)))].filter((x) => x < thisMonth)) {
    const end = addDays(nextMonth(m), -1);
    const list = mine.filter((s) => s.day >= m && s.day <= end);
    const totals = sumBy(list);
    const eligible = [...totals.keys()].filter((u) => new Set(list.filter((s) => s.user_id === u).map((s) => s.day)).size >= TROPHY_MIN_DAYS);
    const last = soleLast(totals, eligible);
    if (last) push('participation', last, end);
  }

  const order = (k: string) => (AWARDS[k]?.tone === 'gold' ? 0 : AWARDS[k]?.tone === 'fire' ? 1 : 2);
  return out.sort((a, b) => b.day.localeCompare(a.day) || order(a.key) - order(b.key));
}

/** Who holds the league's crown right now, if anyone. `awards` as returned by leagueAwards. */
export const crownHolder = (awards: Award[]): string | undefined => awards.find((a) => a.key === 'crown')?.userId;
