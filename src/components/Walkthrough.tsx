import { useEffect, useRef, useState, type ReactNode } from 'react';

const reducedMotion = () => {
  try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
};

/** What a step's buttons can do: move on now, or move on once the person comes back from another app. */
export interface StepControls {
  next: () => void;
  /** Call as you send them to another app (Shortcuts, a game): the walkthrough moves on when they return. */
  nextOnReturn: () => void;
}

export interface WalkStep {
  id: string;
  title: string;
  /** At most one short line under the clip. */
  note?: ReactNode;
  /** A looping clip at /setup/<clip>.mp4 (with /setup/<clip>.jpg as its first frame). */
  clip?: string;
  /** Shown in the phone frame when there's no clip yet. */
  icon: string;
  action?: (c: StepControls) => ReactNode;
}

/**
 * A one-step-at-a-time setup guide: a heading, a looping clip in a phone frame, one main button, and
 * Back / dots / Next. The current step is remembered on this device (`storageKey`), so leaving to set
 * something up elsewhere and coming back lands on the same step, or the next one if the step's button
 * said it would leave the app (see StepControls.nextOnReturn).
 */
export function Walkthrough({ steps, storageKey }: { steps: WalkStep[]; storageKey: string }) {
  const [i, setI] = useState(() => {
    try { return Math.min(steps.length - 1, Math.max(0, Number(localStorage.getItem(storageKey) ?? 0))); } catch { return 0; }
  });
  const leaving = useRef(false);
  const go = (n: number) => setI(Math.min(steps.length - 1, Math.max(0, n)));

  useEffect(() => { try { localStorage.setItem(storageKey, String(i)); } catch { /* ignore */ } }, [i, storageKey]);
  useEffect(() => {
    const back = () => {
      if (document.visibilityState === 'visible' && leaving.current) { leaving.current = false; setI((n) => Math.min(steps.length - 1, n + 1)); }
    };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [steps.length]);

  const step = steps[i];
  const controls: StepControls = { next: () => go(i + 1), nextOnReturn: () => { leaving.current = true; } };

  return (
    <section className="walk" aria-roledescription="setup guide" aria-label={`Step ${i + 1} of ${steps.length}: ${step.title}`}>
      <p className="eyebrow walk-count">Step {i + 1} of {steps.length}</p>
      <h3 className="walk-title">{step.title}</h3>
      <div className="phone-frame">
        {step.clip ? <Clip key={step.id} name={step.clip} /> : <span className="phone-icon" aria-hidden>{step.icon}</span>}
      </div>
      {step.note && <p className="walk-note">{step.note}</p>}
      {step.action && <div className="walk-action">{step.action(controls)}</div>}
      <nav className="walk-nav" aria-label="Setup steps">
        <button type="button" className="btn ghost small" onClick={() => go(i - 1)} disabled={i === 0}>Back</button>
        <span className="walk-dots">
          {steps.map((s, k) => (
            <button key={s.id} type="button" className={k === i ? 'on' : k < i ? 'done' : ''}
              aria-label={`Step ${k + 1}: ${s.title}`} aria-current={k === i ? 'step' : undefined} onClick={() => go(k)} />
          ))}
        </span>
        <button type="button" className="btn ghost small" onClick={() => go(i + 1)} disabled={i === steps.length - 1}>Next</button>
      </nav>
    </section>
  );
}

/** A muted looping clip with a thin bar showing where it is in the loop. Loads only when shown. */
function Clip({ name }: { name: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const still = reducedMotion();

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const v = video.current;
      if (v && bar.current && v.duration) bar.current.style.transform = `scaleX(${v.currentTime / v.duration})`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <>
      <video ref={video} src={`/setup/${name}.mp4`} poster={`/setup/${name}.jpg`}
        muted playsInline loop autoPlay={!still} controls={still} preload="metadata" aria-hidden={!still} />
      {!still && <span className="clip-bar" aria-hidden><span ref={bar} /></span>}
    </>
  );
}
