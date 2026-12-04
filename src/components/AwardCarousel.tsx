import { useEffect, useRef, useState } from 'react';
import { getGame } from '@shared/games';
import { AWARDS, type Award } from '../lib/awards';
import { prettyDay } from '../lib/dates';
import type { Profile } from '../lib/types';

const reducedMotion = () => {
  try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
};

/**
 * This week's awards as a swipeable row of small cards, one per award: icon and name, the winner's
 * emoji and name, a two-line description, and the game and day. Cards snap into place with native
 * scrolling and the next card peeks in so it's clear there's more. Dots show where you are and jump.
 */
export function AwardCarousel({ awards, profiles }: { awards: Award[]; profiles: Map<string, Profile> }) {
  const track = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const onScroll = () => {
      const card = el.firstElementChild as HTMLElement | null;
      if (!card) return;
      const step = card.offsetWidth + parseFloat(getComputedStyle(el).columnGap || '0');
      // The last card can't scroll fully to the start, so reaching the end counts as the last card.
      const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 2;
      setActive(atEnd ? awards.length - 1 : Math.max(0, Math.min(awards.length - 1, Math.round(el.scrollLeft / step))));
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [awards.length]);

  // Scroll only the carousel (never the page, which would turn flipped game cards back).
  const jump = (i: number) => {
    const el = track.current;
    const card = el?.children[i] as HTMLElement | undefined;
    if (!el || !card) return;
    el.scrollTo({ left: card.offsetLeft - parseFloat(getComputedStyle(el).paddingLeft || '0'), behavior: reducedMotion() ? 'auto' : 'smooth' });
  };

  return (
    <div className="award-carousel">
      <div className="award-track" ref={track} role="list" aria-label="This week’s awards">
        {awards.map((a, i) => {
          const info = AWARDS[a.key];
          if (!info) return null;
          const p = profiles.get(a.userId);
          const game = a.gameId ? getGame(a.gameId)?.name : undefined;
          return (
            <article key={a.id} role="listitem" className={`award-card tone-${info.tone}`}
              aria-label={`${info.title}: ${p?.display_name ?? 'Someone'}. ${info.desc}`} aria-posinset={i + 1} aria-setsize={awards.length}>
              <div className="ac-top">
                <span className="ac-emoji" aria-hidden>{info.emoji}</span>
                <strong className="ac-title">{info.title}</strong>
              </div>
              <p className="ac-winner"><span aria-hidden>{p?.avatar ?? '🙂'}</span> {p?.display_name ?? 'Someone'}</p>
              <p className="ac-desc">{info.desc}</p>
              <p className="ac-meta">{game ? `${game} · ` : ''}{prettyDay(a.day)}</p>
            </article>
          );
        })}
      </div>
      {awards.length > 1 && (
        <div className="award-dots" role="tablist" aria-label="Choose an award">
          {awards.map((a, i) => (
            <button key={a.id} type="button" role="tab" aria-selected={i === active}
              aria-label={`Award ${i + 1} of ${awards.length}`} className={i === active ? 'on' : ''} onClick={() => jump(i)} />
          ))}
        </div>
      )}
    </div>
  );
}
