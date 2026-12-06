// Dev-only previews (not included in production builds):
//   /demo?game=maptap            celebration screen
//   /demo?chart=week|month|all   league graph with fake players (&still skips the draw-in, &since=N fakes a league started N days ago)
//   /demo?cards                  Game by game cards with fake players (&flipped starts them on the stats side,
//                                &scroll=N scrolls N px a moment after load, to check they turn back,
//                                &members=N for a league of 2-10, &posted=K for only K posters today,
//                                &longname gives "me" a very long name)
//   /demo?awards                 Awards this week carousel with fake winners (&from=N starts at the Nth)
//   /demo?setup&tab=ios|android&step=N   the phone setup walkthrough on step N (1-based)
import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { parseShare } from '@shared/games';
import { scoreAwardKeys } from '../lib/awards';
import type { Score } from '../lib/types';
import { Celebration } from '../components/Celebration';
import { LineRace } from '../components/LineRace';
import { dailyRankRace, pointsRace } from '../lib/series';
import { RankRace } from '../components/RankRace';
import { GameCard } from '../components/GameCard';
import { PhoneSetup } from '../components/PhoneSetup';
import { AwardCarousel } from '../components/AwardCarousel';
import type { Award } from '../lib/awards';
import { rankBoard } from '../lib/standings';
import { addDays, today, weekStart, monthStart } from '../lib/dates';
import type { Profile } from '../lib/types';

const FAKE: Profile[] = [
  { id: 'me', display_name: 'Valmik', avatar: '🐵', color: '#FF6B2C', onboarded: true },
  { id: 'b', display_name: 'Sam', avatar: '🐥', color: '#2F7FE8', onboarded: true },
  { id: 'c', display_name: 'Priya', avatar: '🦊', color: '#19A974', onboarded: true },
  { id: 'd', display_name: 'Jordan', avatar: '🐼', color: '#6C5CE7', onboarded: true },
  { id: 'e', display_name: 'Alex', avatar: '🦈', color: '#0A2340', onboarded: true },
];

function ChartDemo({ period, still, since }: { period: string; still: boolean; since: number | null }) {
  const end = today();
  const periodStart = period === 'week' ? weekStart(end) : period === 'month' ? monthStart(end) : addDays(end, -180);
  const leagueStart = since === null ? periodStart : addDays(end, -since);
  const start = leagueStart > periodStart ? leagueStart : periodStart;
  const scores: Score[] = [];
  let id = 0;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let d = start; d <= end; d = addDays(d, 1)) {
    FAKE.forEach((p, k) => {
      if (rnd() < 0.2 + k * 0.08) return;
      const points = Math.round(30 + rnd() * 60 + (k === 1 ? 10 : 0));
      scores.push({ id: ++id, user_id: p.id, game_id: 'wordle', day: d, score: points, points, display: '', failed: false, puzzle: null, meta: {}, source: 'app', created_at: d });
    });
  }
  const ids = FAKE.map((p) => p.id);
  const profiles = new Map(FAKE.map((p) => [p.id, p]));
  return (
    <div className="page wide" style={{ paddingTop: 24 }}>
      {period === 'all'
        ? <LineRace race={pointsRace(scores, ids, ['wordle'], start, end, 'week')} profiles={profiles} me="me" animate={!still} />
        : <RankRace race={dailyRankRace(scores, ids, ['wordle'], start, start, end)} profiles={profiles} me="me" animate={!still} axis={period === 'month' ? 'date' : 'weekday'} />}
    </div>
  );
}

const MORE_FAKE: Profile[] = [
  { id: 'f', display_name: 'Maximiliana Featherstone', avatar: '🦄', color: '#E84393', onboarded: true },
  { id: 'g', display_name: 'Kai', avatar: '🐙', color: '#00A8A8', onboarded: true },
  { id: 'h', display_name: 'Noor', avatar: '🦉', color: '#B07D2B', onboarded: true },
  { id: 'i', display_name: 'Theo', avatar: '🐸', color: '#4CAF50', onboarded: true },
  { id: 'j', display_name: 'Rin', avatar: '🐯', color: '#E67E22', onboarded: true },
];

function CardsDemo({ flipped, scroll, members, postedToday, longName }: { flipped: boolean; scroll: number; members: number; postedToday: number | null; longName: boolean }) {
  const people = [...FAKE, ...MORE_FAKE].slice(0, Math.max(2, Math.min(10, members)))
    .map((p) => (longName && p.id === 'me' ? { ...p, display_name: 'Dixon the Magnificent Wordsmith' } : p));
  useEffect(() => {
    if (!scroll) return;
    const t = setTimeout(() => scrollTo(0, scroll), 600);
    return () => clearTimeout(t);
  }, [scroll]);
  const end = today();
  const scores: Score[] = [];
  let id = 0;
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const make: Record<string, () => { score: number; points: number; display: string; failed?: boolean }> = {
    wordle: () => { const g = 2 + Math.floor(rnd() * 5); const x = rnd() < 0.08; return { score: x ? 7 : g, points: x ? 0 : [0, 100, 90, 75, 60, 40, 20][g], display: x ? 'X/6' : `${g}/6`, failed: x }; },
    maptap: () => { const v = Math.round(600 + rnd() * 380); return { score: v, points: v / 10, display: String(v) }; },
    mini: () => { const v = Math.round(25 + rnd() * 120); return { score: v, points: Math.max(5, 100 - ((v - 20) * 100) / 280), display: `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}` }; },
    connections: () => { const m = Math.floor(rnd() * 5); const x = m === 4; return { score: m, points: x ? 16 : [100, 80, 60, 40][m], display: x ? '2/4 groups' : m === 0 ? 'Perfect' : `${m} mistake${m === 1 ? '' : 's'}`, failed: x }; },
  };
  for (let d = addDays(end, -30); d <= end; d = addDays(d, 1)) {
    for (const game of Object.keys(make)) {
      people.forEach((p, k) => {
        if (rnd() < 0.15 + k * 0.1) return;
        const v = make[game]();
        scores.push({ id: ++id, user_id: p.id, game_id: game, day: d, ...v, failed: Boolean(v.failed), puzzle: null, meta: {}, source: 'app', created_at: `${d}T${10 + k}:00:00Z` });
      });
    }
  }
  const ids = people.map((p) => p.id);
  const profiles = new Map(people.map((p) => [p.id, p]));
  // Early in the day: only the first `postedToday` posters per game have posted yet.
  const shown = postedToday === null ? scores : scores.filter((s) => {
    if (s.day !== end) return true;
    const today = scores.filter((x) => x.day === end && x.game_id === s.game_id);
    return today.indexOf(s) < postedToday;
  });
  return (
    <div className="page" style={{ paddingTop: 24 }}>
      <div className="boards">
        {Object.keys(make).map((g) => (
          <GameCard key={g} gameId={g} board={rankBoard(shown.filter((s) => s.game_id === g && s.day === end))}
            scores={shown} memberIds={ids} profiles={profiles} me="me" defaultFlipped={flipped} />
        ))}
      </div>
      <div style={{ height: 1200 }} />
    </div>
  );
}

function AwardsDemo({ from }: { from: number }) {
  const end = today();
  const list: [string, string, number, string?][] = [
    ['crown', 'me', 0], ['atlas', 'c', 0, 'maptap'], ['disconnected', 'b', 1, 'connections'],
    ['streak7', 'd', 1], ['ace', 'e', 2, 'wordle'], ['kiddie', 'me', 3, 'krillion'], ['sweep', 'c', 4],
  ];
  const awards: Award[] = [...list.slice(from), ...list.slice(0, from)].map(([key, userId, ago, gameId]) => ({ id: `${key}|${userId}`, key, userId, day: addDays(end, -ago), gameId }));
  return (
    <div className="page" style={{ paddingTop: 24 }}>
      <section>
        <h2 className="section-title">Awards this week</h2>
        <AwardCarousel awards={awards} profiles={new Map(FAKE.map((p) => [p.id, p]))} />
      </section>
    </div>
  );
}

const SAMPLES: Record<string, string> = {
  maptap: 'www.maptap.gg November 18\n93🏆 87🎉 71😁 99🏆 64🙂\nFinal score: 912',
  krillion: 'Krillion #126 🦐\n360\n\n🫧🏮🐟🏮🦑🦑🐟',
  wordle: 'Wordle 1,612 2/6\n⬛🟨⬛⬛⬛\n🟩🟩🟩🟩🟩',
  connections: 'Connections\nPuzzle #532\n🟪🟪🟪🟪\n🟦🟦🟦🟦\n🟩🟩🟩🟩\n🟨🟨🟨🟨',
  plane: 'Plain Game #026 — ✈️ 1,742 m\n🎯⬜⬜🟧⬜⬜⬜  ⭐ Golden: round 7',
  yeastimate: 'Yeastimate #25 · 1,393\n🟨🔥⬜🟨🟨⬜🔥\nStill Proving',
  mini: 'I solved the New York Times Mini Crossword in 0:27!',
};

export default function Demo() {
  const [p] = useSearchParams();
  if (p.has('setup')) {
    const tab = p.get('tab') === 'android' ? 'android' : 'ios';
    try { localStorage.setItem(`bb.setupStep.${tab}`, String(Math.max(0, Number(p.get('step') ?? 1) - 1))); } catch { /* ignore */ }
    return <div className="page" style={{ paddingTop: 24 }}><section className="card stack"><PhoneSetup defaultTab={tab} /></section></div>;
  }
  if (p.has('awards')) return <AwardsDemo from={Number(p.get('from') ?? 0)} />;
  if (p.has('cards')) {
    return <CardsDemo flipped={p.has('flipped')} scroll={Number(p.get('scroll') ?? 0)}
      members={Number(p.get('members') ?? 5)} postedToday={p.get('posted') === null ? null : Number(p.get('posted'))} longName={p.has('longname')} />;
  }
  if (p.get('chart')) return <ChartDemo period={p.get('chart')!} still={p.has('still')} since={p.get('since') ? Number(p.get('since')) : null} />;
  const game = p.get('game') ?? 'maptap';
  const r = parseShare(SAMPLES[game] ?? SAMPLES.maptap)!;
  const score: Score & { awardKeys: string[] } = {
    id: 1, user_id: 'me', game_id: r.gameId, day: '2026-11-18', score: r.score, points: r.points, display: r.display,
    failed: Boolean(r.failed), puzzle: r.puzzle ?? null, meta: r.meta ?? {}, source: 'app', created_at: new Date().toISOString(), awardKeys: [],
  };
  score.awardKeys = scoreAwardKeys(score);
  return (
    <div className="celebrate-page">
      <Celebration score={score}>
        <div className="rank-list">
          <span className="rank-chip"><strong>#1</strong> of 5 in The Lunch Table →</span>
        </div>
      </Celebration>
    </div>
  );
}
