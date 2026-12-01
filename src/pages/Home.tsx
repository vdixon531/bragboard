import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { GAMES, getGame } from '@shared/games';
import { useAuth } from '../lib/auth';
import { leagueMembers, myLeagues, myScoresOn, scoresFor, updateProfile } from '../lib/api';
import { addDays, today } from '../lib/dates';
import { carriedPlaces } from '../lib/standings';
import type { League, Score } from '../lib/types';
import { Avatar, Shell, Spinner, gameVars } from '../components/ui';
import { markPhoneSetupSeen, phoneSetupSeen } from '../components/PhoneSetup';

/** Your place in a league today and yesterday (1 = top). */
interface Place { now: number; before: number }
/** How far back the carried-over daily order is worked out from. */
const PLACE_HISTORY_DAYS = 60;

async function placeIn(l: League, me: string): Promise<Place | null> {
  const ids = (await leagueMembers(l.id)).map((m) => m.user_id); // join order
  const from = addDays(today(), -PLACE_HISTORY_DAYS);
  const p = carriedPlaces(await scoresFor(ids, l.games, from), ids, l.games, from, today(), addDays);
  const now = p.today.get(me);
  return now ? { now, before: p.yesterday.get(me) ?? now } : null;
}

function PlaceBadge({ place }: { place?: Place | null }) {
  if (!place) return null;
  const dir = place.now < place.before ? 'up' : place.now > place.before ? 'down' : 'same';
  const label = dir === 'up' ? `up from ${place.before} yesterday` : dir === 'down' ? `down from ${place.before} yesterday` : 'same as yesterday';
  return (
    <span className={`lc-place ${dir}`} aria-label={`Your place today: ${place.now}, ${label}`}>
      {place.now} <span aria-hidden>{dir === 'up' ? '▲' : dir === 'down' ? '▼' : '–'}</span>
    </span>
  );
}

export default function Home() {
  const { session, profile, refreshProfile } = useAuth();
  const nav = useNavigate();
  const [leagues, setLeagues] = useState<League[] | null>(null);
  const [places, setPlaces] = useState<Record<string, Place | null>>({});
  const [mine, setMine] = useState<Score[]>([]);
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [setupSeen, setSetupSeen] = useState(phoneSetupSeen);
  // Editing today's card: a draft of the games you've added and hidden, saved on Done.
  const [draft, setDraft] = useState<{ add: string[]; hide: string[] } | null>(null);
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!session) return;
    const uid = session.user.id;
    Promise.all([myLeagues(uid), myScoresOn(uid, today())])
      .then(([l, s]) => {
        setLeagues(l); setMine(s);
        for (const lg of l) {
          placeIn(lg, uid).then((p) => setPlaces((cur) => ({ ...cur, [lg.id]: p }))).catch(() => {});
        }
      })
      .catch((e) => setErr(e.message));
  }, [session]);

  const leagueGames = [...new Set((leagues ?? []).flatMap((l) => l.games))];
  const add = draft?.add ?? profile?.card_add ?? [];
  const hide = draft?.hide ?? profile?.card_hide ?? [];
  const gameIds = [...leagueGames, ...add.filter((g) => !leagueGames.includes(g))].filter((g) => !hide.includes(g) && getGame(g));
  const addable = GAMES.filter((g) => !gameIds.includes(g.id));
  const posted = new Map(mine.map((s) => [s.game_id, s]));
  const doneCount = gameIds.filter((g) => posted.has(g)).length;
  const hour = new Date().getHours();
  const hello = hour < 5 ? 'Up late' : hour < 12 ? 'Morning' : hour < 18 ? 'Afternoon' : 'Evening';

  const removeGame = (g: string) => setDraft({
    add: add.filter((x) => x !== g),
    hide: leagueGames.includes(g) ? [...new Set([...hide, g])] : hide,
  });
  const addGame = (g: string) => {
    setDraft({ add: leagueGames.includes(g) ? add : [...new Set([...add, g])], hide: hide.filter((x) => x !== g) });
    setPicking(false);
  };
  async function saveCard() {
    if (!session || !draft) { setDraft(null); return; }
    setSaving(true);
    try {
      await updateProfile(session.user.id, { card_add: draft.add, card_hide: draft.hide });
      await refreshProfile();
      setDraft(null); setPicking(false);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  const editing = draft !== null;

  return (
    <Shell>
      <section className="hello">
        <Avatar profile={profile} size={52} />
        <div>
          <h1>{hello}, {profile?.display_name}</h1>
          <p className="muted">
            {gameIds.length === 0 ? 'Start a league or join one to get going.'
              : doneCount === gameIds.length ? 'Full card posted today. Go gloat.'
              : `${doneCount} of ${gameIds.length} games posted today.`}
          </p>
        </div>
      </section>

      <Link to="/post" className="post-cta">
        <span className="post-cta-icon" aria-hidden>📋</span>
        <span>
          <strong>Post a score</strong>
          <small>Paste a share result, or use the share button in your game</small>
        </span>
        <span aria-hidden className="post-cta-arrow">→</span>
      </Link>

      {!setupSeen && (
        <div className="card tip setup-nudge">
          <div>
            <strong>📲 Post straight from your game’s Share button</strong>
            <p className="small">One-time setup for your phone. Takes about a minute.</p>
          </div>
          <div className="row gap">
            <Link to="/me#phone" className="btn primary small" onClick={() => { markPhoneSetupSeen(); }}>Set it up</Link>
            <button className="btn ghost small" onClick={() => { markPhoneSetupSeen(); setSetupSeen(true); }}>Dismiss</button>
          </div>
        </div>
      )}

      {err && <p className="error">{err}</p>}
      {!leagues && !err && <Spinner />}

      {leagues && (gameIds.length > 0 || editing || leagueGames.length > 0 || add.length > 0) && (
        <section>
          <div className="section-head">
            <h2 className="section-title">Today’s card</h2>
            {editing
              ? <button className="btn primary small" onClick={saveCard} disabled={saving}>{saving ? 'Saving…' : 'Done'}</button>
              : <button className="btn ghost small" onClick={() => setDraft({ add, hide })}>Edit</button>}
          </div>
          <div className="today-grid">
            {gameIds.map((id) => {
              const g = getGame(id)!;
              const s = posted.get(id);
              const body = (
                <>
                  <span className="tt-emoji" aria-hidden>{g.emoji}</span>
                  <span className="tt-name">{g.name}</span>
                  <span className="tt-score">{s ? s.display : 'Play ↗'}</span>
                </>
              );
              if (editing) {
                return (
                  <div key={id} className={`today-tile ${s ? `done motif-${g.theme.motif}` : 'todo'} editing`} style={gameVars(g)}>
                    {body}
                    <button className="tt-remove" onClick={() => removeGame(id)} aria-label={`Remove ${g.name} from today’s card`}>✕</button>
                  </div>
                );
              }
              return s ? (
                <div key={id} className={`today-tile done motif-${g.theme.motif}`} style={gameVars(g)}>
                  {body}
                  <span className="tt-check" aria-label="posted">✓</span>
                </div>
              ) : (
                <a key={id} href={g.url} target="_blank" rel="noreferrer" className="today-tile todo" style={gameVars(g)}>{body}</a>
              );
            })}
            {editing && addable.length > 0 && (
              <button className="today-tile add" onClick={() => setPicking((v) => !v)} aria-expanded={picking}>
                <span className="tt-emoji" aria-hidden>＋</span>
                <span className="tt-name">Add game</span>
              </button>
            )}
          </div>
          {editing && picking && (
            <div className="card add-picker">
              <p className="small muted">Add a game to today’s card. It won’t change any league.</p>
              <div className="chip-row">
                {addable.map((g) => (
                  <button key={g.id} className="game-chip" style={gameVars(g)} onClick={() => addGame(g.id)}>
                    <span aria-hidden>{g.emoji}</span> {g.name}
                  </button>
                ))}
              </div>
            </div>
          )}
          {!editing && gameIds.length === 0 && <p className="muted">Your card is empty. Tap Edit to add games.</p>}
        </section>
      )}

      {leagues && (
        <section>
          <div className="section-head">
            <h2 className="section-title">Your leagues</h2>
            <Link to="/new" className="btn primary icon-btn" aria-label="Start a league" title="Start a league">+</Link>
          </div>
          {leagues.length === 0 && (
            <div className="empty">
              <p className="empty-emoji" aria-hidden>🏁</p>
              <p><strong>No leagues yet.</strong> Tap + to start one for your group chat, or join one with the code a friend sent you.</p>
            </div>
          )}
          <div className="league-list">
            {leagues.map((l) => {
              const g = getGame(l.theme) ?? getGame(l.games[0]);
              return (
                <Link key={l.id} to={`/league/${l.id}`} className={`league-card motif-${g?.theme.motif ?? 'dots'}`} style={gameVars(g)}>
                  <span className="lc-name">{l.name}</span>
                  <PlaceBadge place={places[l.id]} />
                </Link>
              );
            })}
          </div>
          <form className="join-inline" onSubmit={(e) => { e.preventDefault(); if (code.trim()) nav(`/join/${code.trim().toUpperCase()}`); }}>
            <label htmlFor="code" className="sr">Invite code</label>
            <input id="code" placeholder="Invite code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
            <button className="btn" disabled={code.trim().length < 4}>Join</button>
          </form>
        </section>
      )}
    </Shell>
  );
}
