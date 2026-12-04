import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { getGame } from '@shared/games';
import { AWARDS, type Award } from '../lib/awards';
import { prettyDay } from '../lib/dates';
import type { Profile } from '../lib/types';

const reducedMotion = () => {
  try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
};
/** Quiet time after the last scroll event before the row counts as settled. */
const SETTLE_MS = 140;

/**
 * This week's awards as an endless carousel of small cards: the selected card sits in the centre and the
 * cards either side shrink, fade and blur slightly the further they are from it. Swipe either way forever.
 *
 * It loops by rendering the list three times and starting on the middle copy. When a swipe settles in the
 * first or last copy, the row jumps (without animation) to the same card in the middle copy, so there's
 * always room to keep going. The side-card look is driven by each card's distance from the centre (`--d`,
 * 0 in the middle to 1 a card away), updated on every scroll frame so it follows the finger.
 * Tapping a side card brings it to the centre; the dots jump the short way round.
 */
export function AwardCarousel({ awards, profiles }: { awards: Award[]; profiles: Map<string, Profile> }) {
  const n = awards.length;
  const loop = n > 1;
  const copies = loop ? 3 : 1;
  const track = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

  const cards = () => [...(track.current?.children ?? [])] as HTMLElement[];
  const centreOf = (c: HTMLElement) => c.offsetLeft + c.offsetWidth / 2;
  const scrollToCard = (k: number, smooth: boolean) => {
    const el = track.current;
    const c = cards()[k];
    if (!el || !c) return;
    el.scrollTo({ left: centreOf(c) - el.clientWidth / 2, behavior: smooth && !reducedMotion() ? 'smooth' : 'instant' });
  };
  /** Index (in the rendered row) of the card nearest the centre. */
  const centred = () => {
    const el = track.current;
    if (!el) return 0;
    const mid = el.scrollLeft + el.clientWidth / 2;
    const all = cards();
    let best = 0;
    all.forEach((c, k) => { if (Math.abs(centreOf(c) - mid) < Math.abs(centreOf(all[best]) - mid)) best = k; });
    return best;
  };

  // Each card's distance from the centre drives its size, fade and blur.
  const paint = useCallback(() => {
    const el = track.current;
    if (!el) return;
    const mid = el.scrollLeft + el.clientWidth / 2;
    for (const c of cards()) c.style.setProperty('--d', Math.min(1, Math.abs(centreOf(c) - mid) / c.offsetWidth).toFixed(3));
    setActive(centred() % Math.max(1, n));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n]);

  // Start on the first award of the middle copy.
  useLayoutEffect(() => {
    scrollToCard(loop ? n : 0, false);
    paint();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n, loop, paint]);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    let raf = 0;
    let idle: ReturnType<typeof setTimeout> | undefined;
    // Once settled outside the middle copy, jump to the same card in it (invisible: the cards match).
    const settle = () => {
      if (!loop) return;
      const k = centred();
      if (k < n || k >= 2 * n) { scrollToCard(n + (k % n), false); paint(); }
    };
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(paint);
      clearTimeout(idle);
      idle = setTimeout(settle, SETTLE_MS);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', paint);
    return () => { el.removeEventListener('scroll', onScroll); removeEventListener('resize', paint); cancelAnimationFrame(raf); clearTimeout(idle); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n, loop, paint]);

  // Dots: go to award i the short way round from wherever the row is now.
  const jump = (i: number) => {
    const k = centred();
    let delta = (((i - (k % n)) % n) + n) % n;
    if (loop && delta > n / 2) delta -= n;
    scrollToCard(k + delta, true);
  };

  return (
    <div className="award-carousel">
      <div className={`award-track ${loop ? '' : 'single'}`} ref={track} role="list" aria-label="This week’s awards">
        {Array.from({ length: copies }, (_, copy) => awards.map((a, i) => {
          const info = AWARDS[a.key];
          if (!info) return null;
          const p = profiles.get(a.userId);
          const game = a.gameId ? getGame(a.gameId)?.name : undefined;
          const clone = loop && copy !== 1; // the outer copies only exist for looping
          return (
            <article key={`${copy}-${a.id}`} role={clone ? undefined : 'listitem'} aria-hidden={clone || undefined}
              className={`award-card tone-${info.tone}`}
              aria-label={clone ? undefined : `${info.title}: ${p?.display_name ?? 'Someone'}. ${info.desc}`}
              onClick={(e) => { if (Number(e.currentTarget.style.getPropertyValue('--d')) > 0.3) scrollToCard(copy * n + i, true); }}>
              <div className="ac-top">
                <span className="ac-emoji" aria-hidden>{info.emoji}</span>
                <strong className="ac-title">{info.title}</strong>
              </div>
              <p className="ac-winner"><span aria-hidden>{p?.avatar ?? '🙂'}</span> {p?.display_name ?? 'Someone'}</p>
              <p className="ac-desc">{info.desc}</p>
              <p className="ac-meta">{game ? `${game} · ` : ''}{prettyDay(a.day)}</p>
            </article>
          );
        }))}
      </div>
      {loop && (
        <div className="award-dots" role="tablist" aria-label="Choose an award">
          {awards.map((a, i) => (
            <button key={a.id} type="button" role="tab" aria-selected={i === active}
              aria-label={`Award ${i + 1} of ${n}`} className={i === active ? 'on' : ''} onClick={() => jump(i)} />
          ))}
        </div>
      )}
    </div>
  );
}
