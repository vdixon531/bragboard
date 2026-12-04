import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { getGame } from '@shared/games';
import type { Profile, Score } from '../lib/types';
import type { Ranked } from '../lib/standings';
import { MIN_PLAYS, cardFront, formatAvg, gameStats, ordinal } from '../lib/gameStats';
import { Avatar, Medal, gameVars } from './ui';

/** Scrolling this far after flipping turns the card all the way back to today's scores. */
const SCROLL_TO_FLIP_BACK = 120;
/**
 * How much of the remaining turn the card covers each frame while following the scroll. Lower is
 * smoother and lazier; 0.08 settles in about half a second at 60fps, so a quick flick still reads as a
 * turn and a slow scroll moves it slowly.
 */
const GLIDE = 0.08;
/** A sideways swipe at least this long, and mostly sideways, flips the card. */
const SWIPE_MIN = 40;

const reducedMotion = () => {
  try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
};

/**
 * One game in "Game by game": today's board on the front, all-time stats for the league on the back.
 * Tap anywhere but the game's link to flip. Once flipped, scrolling turns the card back with the scroll
 * (all the way after SCROLL_TO_FLIP_BACK px): the scroll sets where the card should be, and it glides
 * there frame by frame, so it moves slowly with a slow scroll and never snaps. Stop partway and it
 * glides to whichever side is closer. A sideways swipe also flips the card, turning the way the finger
 * went; swiping the same way again keeps it spinning that way. Up and down stays with the page.
 * With reduced motion the sides swap instantly.
 *
 * Every card in a league is the same height, front and back: room for one row per member (up to
 * CARD_ROWS, plus a "+N" line in bigger leagues) or the stats back, whichever is taller. The front lists
 * the whole league so it never looks empty: posters first, then a faded row for everyone yet to play.
 */
export function GameCard({ gameId, board, scores, memberIds, profiles, me, defaultFlipped = false }: {
  gameId: string; board: Ranked[];
  scores: Score[]; memberIds: string[]; profiles: Map<string, Profile>; me: string; defaultFlipped?: boolean;
}) {
  const g = getGame(gameId);
  const [turn, setTurn] = useState(defaultFlipped ? 1 : 0); // 0 = today's board, 1 = stats
  const [scrubbing, setScrubbing] = useState(false);       // following the scroll: no CSS transition
  const [dir, setDir] = useState<1 | -1>(1);               // which way the card turns: + swipes right, - left
  const [spin, setSpin] = useState(0);                     // extra full turns so a same-way swipe keeps going
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);                            // swallow the click a mouse drag ends with
  const anchor = useRef(0);                                // scroll position the card last settled at
  const shown = useRef(turn);                              // where the card is drawn right now
  const target = useRef(turn);                             // where the scroll wants it
  const frame = useRef(0);
  const open = turn > 0;
  // Worked out up front so the back is laid out (and the card sized to fit it) before the first flip.
  const stats = useMemo(() => gameStats(scores, memberIds, gameId, me), [scores, memberIds, gameId, me]);
  const front = useMemo(() => cardFront(board, memberIds, me), [board, memberIds, me]);

  // Ease the drawn angle toward the target a little each frame until it arrives.
  const glide = () => {
    cancelAnimationFrame(frame.current);
    const step = () => {
      const gap = target.current - shown.current;
      shown.current = Math.abs(gap) < 0.002 ? target.current : shown.current + gap * GLIDE;
      setTurn(shown.current);
      if (shown.current !== target.current) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
  };
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  useEffect(() => {
    if (!open) return;
    anchor.current = window.scrollY;
    let idle: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      const moved = Math.min(1, Math.abs(window.scrollY - anchor.current) / SCROLL_TO_FLIP_BACK);
      clearTimeout(idle);
      if (reducedMotion()) {
        if (moved >= 1) { shown.current = target.current = 0; setTurn(0); }
        return;
      }
      setScrubbing(true);
      target.current = 1 - moved;
      glide();
      // Scrolling stopped partway: glide to the nearer side.
      if (moved < 1) {
        idle = setTimeout(() => {
          if (target.current >= 0.5) { anchor.current = window.scrollY; target.current = 1; } else target.current = 0;
          glide();
        }, 160);
      }
    };
    addEventListener('scroll', onScroll, { passive: true });
    return () => { removeEventListener('scroll', onScroll); clearTimeout(idle); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!g) return null;
  // A tap or swipe turns the card with the CSS transition (0.9s), from wherever it is. A swipe picks the
  // direction: onto the stats it turns the way the finger went; back to today it carries on the same
  // way if swiped the same way again (a full extra turn, tidied away once it lands), or unwinds if not.
  const toggle = (swipeDir?: 1 | -1) => {
    cancelAnimationFrame(frame.current);
    const next = turn > 0 ? 0 : 1;
    if (swipeDir && next === 1) setDir(swipeDir);
    if (swipeDir && next === 0 && swipeDir === dir) setSpin(360 * dir);
    shown.current = target.current = next;
    setScrubbing(false);
    setTurn(next);
  };
  const onClick = (e: MouseEvent) => {
    if (swiped.current) { swiped.current = false; return; }
    if (!(e.target as Element).closest('a')) toggle();
  };
  const onPointerDown = (e: PointerEvent) => { swiped.current = false; swipe.current = { x: e.clientX, y: e.clientY }; };
  const onPointerUp = (e: PointerEvent) => {
    const start = swipe.current;
    swipe.current = null;
    if (!start) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (Math.abs(dx) >= SWIPE_MIN && Math.abs(dx) > 1.5 * Math.abs(dy)) { swiped.current = true; toggle(dx > 0 ? 1 : -1); }
  };
  const onKey = (e: KeyboardEvent) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); toggle(); }
  };
  const name = (id?: string) => (id ? profiles.get(id)?.display_name ?? '–' : '–');
  // A name cell that shows the full name on long-press or hover if it has to be cut short.
  const who = (id?: string) => <dd className="who-cell" title={name(id)}>{name(id)}</dd>;

  return (
    <div className="flip-card" style={gameVars(g)}>
      <div
        className={`flip-inner ${scrubbing || reducedMotion() ? 'scrub' : ''}`}
        style={{ transform: `rotateY(${turn * 180 * dir + spin}deg)`, '--slots': front.slots } as CSSProperties}
        role="button" tabIndex={0} aria-pressed={open}
        aria-label={open ? `${g.name} stats. Activate to show today’s scores.` : `${g.name} today. Activate to show stats.`}
        onClick={onClick} onKeyDown={onKey}
        onPointerDown={onPointerDown} onPointerUp={onPointerUp} onPointerCancel={() => { swipe.current = null; }}
        onTransitionEnd={(e) => {
          // After an extra full turn, quietly drop it so the next flip starts from 0.
          if (e.target === e.currentTarget && e.propertyName === 'transform' && spin !== 0) { setScrubbing(true); setSpin(0); }
        }}
      >
        <article className={`board flip-face motif-${g.theme.motif}`} aria-hidden={turn >= 0.5}>
          <header>
            <a href={g.url} target="_blank" rel="noreferrer"><span aria-hidden>{g.emoji}</span> {g.name}</a>
            <span className="board-count">{board.length}/{memberIds.length}</span>
          </header>
          <ol>
            {front.rows.map(({ userId, ranked }, i) => (
              <li key={userId} className={ranked ? 'slide-in' : 'pending'} style={ranked ? { animationDelay: `${i * 0.06}s` } : undefined}>
                {ranked ? <Medal rank={ranked.rank} /> : <span className="medal plain" aria-hidden />}
                <Avatar profile={profiles.get(userId)} size={24} />
                <span className="bn" title={profiles.get(userId)?.display_name}>{profiles.get(userId)?.display_name}</span>
                {ranked
                  ? <span className={`bs ${ranked.score.failed ? 'failed' : ''}`}>{ranked.score.display}</span>
                  : <span className="bs" aria-label="not played yet">–</span>}
              </li>
            ))}
            {front.hidden.length > 0 && (
              <li className="more">
                <span className="more-faces" aria-hidden>
                  {front.hidden.slice(0, 4).map((h) => <Avatar key={h.userId} profile={profiles.get(h.userId)} size={20} />)}
                </span>
                <span className="bn">+{front.hidden.length} {front.hidden.some((h) => !h.posted) ? 'to play' : 'more'}</span>
              </li>
            )}
          </ol>
        </article>

        <article className={`board flip-face flip-back motif-${g.theme.motif}`} aria-hidden={turn < 0.5}>
          <header>
            <span className="board-title"><span aria-hidden>{g.emoji}</span> {g.name}</span>
            <button type="button" className="flip-back-btn" tabIndex={open ? 0 : -1}
              aria-label="Back to today’s scores" onClick={(e) => { e.stopPropagation(); if (swiped.current) { swiped.current = false; return; } toggle(); }}>
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
                <path d="M9 14 4 9l5-5" />
                <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
              </svg>
            </button>
          </header>
          <dl className="stat-rows">
            <div><dt><span aria-hidden>📈</span> Best avg</dt>{who(stats.bestAvg?.userId)}<dd className="val">{stats.bestAvg ? formatAvg(gameId, stats.bestAvg.avg) : '–'}</dd></div>
            <div><dt><span aria-hidden>🏆</span> Record</dt>{who(stats.record?.user_id)}<dd className="val">{stats.record?.display ?? '–'}</dd></div>
            <div><dt><span aria-hidden>🥇</span> Most wins</dt>{who(stats.mostWins?.userId)}<dd className="val">{stats.mostWins?.wins ?? '–'}</dd></div>
          </dl>
          <div className="stat-you">
            <span className="you-name" title={profiles.get(me)?.display_name}><span aria-hidden>{profiles.get(me)?.avatar}</span> <span className="you-label">{profiles.get(me)?.display_name}</span></span>
            {stats.me.played === 0 ? <span className="you-stats"><span className="you-stat">not played yet</span></span> : (
              <span className="you-stats">
                <span className="you-stat"><small>avg</small> {formatAvg(gameId, stats.me.avg!)}</span>
                <span className="you-stat"><small>best</small> {stats.me.best?.display}</span>
                <span className="you-stat">{stats.me.rank ? <>{ordinal(stats.me.rank)} <small>by avg</small></> : <small>{MIN_PLAYS - stats.me.played} more to rank</small>}</span>
              </span>
            )}
          </div>
        </article>
      </div>
    </div>
  );
}
