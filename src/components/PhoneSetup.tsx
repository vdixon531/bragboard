import { useEffect, useState } from 'react';
import { getGame } from '@shared/games';
import { getShareToken, rotateShareToken, shortcutPostSince } from '../lib/api';
import { useAuth } from '../lib/auth';
import { SUPABASE_URL } from '../lib/supabase';
import type { Score } from '../lib/types';
import { CopyButton } from './ui';
import { Walkthrough, type WalkStep } from './Walkthrough';

export const SHORTCUT_URL = 'https://www.icloud.com/shortcuts/95146a631c214708af85ca093db5d342';

const SETUP_KEY = 'bb.phoneSetupSeen';
/** Per device: setup is about this phone, so a new phone should be nudged again. */
export const phoneSetupSeen = () => { try { return localStorage.getItem(SETUP_KEY) === '1'; } catch { return false; } };
export const markPhoneSetupSeen = () => { try { localStorage.setItem(SETUP_KEY, '1'); } catch { /* ignore */ } };

interface InstallPrompt extends Event { prompt: () => Promise<void> }

/** When this device started the iPhone setup, so the last step can spot the first post made since. */
const SINCE_KEY = 'bb.setupSince';
const setupSince = () => { try { return localStorage.getItem(SINCE_KEY); } catch { return null; } };
const markSetupStart = () => { try { localStorage.setItem(SINCE_KEY, new Date().toISOString()); } catch { /* ignore */ } };
const copyText = async (t: string) => { try { await navigator.clipboard.writeText(t); return true; } catch { return false; } };

export const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** The iPhone / Android instructions for posting from a game's Share button. Used on /setup and Me. */
export function PhoneSetup({ defaultTab }: { defaultTab?: 'ios' | 'android' } = {}) {
  const { session } = useAuth();
  const [token, setToken] = useState<string | null>(null);
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);
  const [firstPost, setFirstPost] = useState<Score | null>(null);
  const [confirmRotate, setConfirmRotate] = useState(false);
  const [tab, setTab] = useState<'ios' | 'android'>(defaultTab ?? (isIOS() ? 'ios' : 'android'));
  const [installEvt, setInstallEvt] = useState<InstallPrompt | null>(null);

  useEffect(() => { getShareToken().then(setToken).catch(() => setToken(null)); }, []);
  useEffect(() => {
    const h = (e: Event) => { e.preventDefault(); setInstallEvt(e as InstallPrompt); };
    window.addEventListener('beforeinstallprompt', h);
    return () => window.removeEventListener('beforeinstallprompt', h);
  }, []);

  // Watch for the first Shortcut post since setup began (checked every few seconds while the page is open).
  useEffect(() => {
    const uid = session?.user.id;
    if (!uid || firstPost) return;
    const since = setupSince() ?? new Date(Date.now() - 10 * 60_000).toISOString();
    const check = () => { if (document.visibilityState === 'visible') shortcutPostSince(uid, since).then((s) => s && setFirstPost(s)).catch(() => {}); };
    check();
    const t = setInterval(check, 4000);
    return () => clearInterval(t);
  }, [session, firstPost]);

  const endpoint = `${SUPABASE_URL}/functions/v1/submit-score`;
  const copyToken = async () => setCopied(token && (await copyText(token)) ? 'yes' : 'no');

  const iosSteps: WalkStep[] = [
    {
      id: 'add', title: 'Add the Shortcut', clip: 'ios-add', icon: '➕',
      note: copied === 'yes' ? 'Your token is copied. You’ll paste it in step 3.'
        : copied === 'no' ? 'Couldn’t copy your token. Step 3 has a copy button.' : 'Tap the button, then Add Shortcut.',
      action: (c) => (
        <a className="btn primary" href={SHORTCUT_URL} target="_blank" rel="noreferrer"
          onClick={() => { markSetupStart(); void copyToken(); c.nextOnReturn(); }}>Add the Shortcut</a>
      ),
    },
    {
      id: 'edit', title: 'Open it to edit', clip: 'ios-edit', icon: '✏️',
      note: <>In Shortcuts, hold <strong>Post To Bragboard</strong>, tap <strong>Edit</strong> and scroll to the token.</>,
      action: (c) => <button type="button" className="btn primary" onClick={c.next}>Got it</button>,
    },
    {
      id: 'token', title: 'Paste your token', clip: 'ios-token', icon: '📋',
      note: <>Tap <strong>*INSERT HERE*</strong>, select it all, and paste. Then tap <strong>Done</strong>.</>,
      action: (c) => (
        <a className="btn primary" href="shortcuts://" onClick={() => { void copyToken(); c.nextOnReturn(); }}>Copy token &amp; open Shortcuts</a>
      ),
    },
    {
      id: 'share', title: 'Share from your game', clip: 'ios-share', icon: '📤',
      note: firstPost
        ? <>✅ Got it! Your {getGame(firstPost.game_id)?.name} {firstPost.display} just posted.</>
        : <>Finish a game, tap <strong>Share</strong>, then <strong>Post To Bragboard</strong>. First time, tap <strong>Always Allow</strong>.</>,
      action: () => (firstPost ? null : <p className="walk-wait" role="status"><span className="dot" /> Waiting for your first post…</p>),
    },
  ];

  const androidSteps: WalkStep[] = [
    {
      id: 'chrome', title: 'Open Bragboard in Chrome', icon: '🌐',
      note: 'Chrome is the browser that can add Bragboard to your Share menu.',
      action: (c) => <button type="button" className="btn primary" onClick={c.next}>I’m in Chrome</button>,
    },
    {
      id: 'install', title: 'Install the app', icon: '📲',
      note: installEvt ? undefined : <>Chrome menu <strong>⋮</strong> → <strong>Install app</strong> or <strong>Add to Home screen</strong>.</>,
      action: (c) => (installEvt
        ? <button type="button" className="btn primary" onClick={async () => { await installEvt.prompt(); c.next(); }}>Install Bragboard</button>
        : <button type="button" className="btn primary" onClick={c.next}>Done</button>),
    },
    {
      id: 'share', title: 'Share from your game', icon: '📤',
      note: <>Tap <strong>Share</strong> in your game and pick <strong>Bragboard</strong>. Only a Copy button? Use <strong>Paste from clipboard</strong> in Bragboard.</>,
    },
  ];

  return (
    <>
      <div className="segmented" role="tablist">
        <button role="tab" aria-selected={tab === 'ios'} className={tab === 'ios' ? 'on' : ''} onClick={() => setTab('ios')}>iPhone</button>
        <button role="tab" aria-selected={tab === 'android'} className={tab === 'android' ? 'on' : ''} onClick={() => setTab('android')}>Android</button>
      </div>

      {tab === 'android' ? (
        <Walkthrough steps={androidSteps} storageKey="bb.setupStep.android" />
      ) : (
        <>
          <Walkthrough steps={iosSteps} storageKey="bb.setupStep.ios" />
          {token && (
            <div className="row gap walk-token">
              <span className="muted small">Your posting token is private: anyone with it can post as you.</span>
              <CopyButton text={token} label="Copy token" />
            </div>
          )}

          <details className="build">
            <summary>Build the Shortcut yourself</summary>
            <ol className="steps">
              <li>Open <strong>Shortcuts</strong> → <strong>+</strong>. Name it <em>Post to Bragboard</em>.</li>
              <li>Tap <strong>ⓘ</strong> → turn on <strong>Show in Share Sheet</strong>. Set it to receive <em>Text</em> and <em>URLs</em>. Under “If there’s no input”, choose <strong>Get Clipboard</strong>.</li>
              <li>Add <strong>Combine Text</strong>: <em>Shortcut Input</em>, separator <strong>New Lines</strong>. (Games share text and a link as separate items; this keeps both.)</li>
              <li>Add <strong>Get Clipboard</strong>. (Backup for games whose Share button only passes a link.)</li>
              <li>
                Add <strong>Get Contents of URL</strong>:
                <div className="kv"><span>URL</span><code className="mono wrap">{endpoint}</code><CopyButton text={endpoint} /></div>
                Method <strong>POST</strong>, Request Body <strong>JSON</strong>, with three Text fields:
                <ul>
                  <li><code>token</code> → your token (paste it)</li>
                  <li><code>text</code> → <em>Combined Text</em></li>
                  <li><code>clip</code> → <em>Clipboard</em></li>
                </ul>
              </li>
              <li>Add <strong>Get Dictionary Value</strong>: key <code>message</code> from <em>Contents of URL</em>.</li>
              <li>Add <strong>Show Notification</strong> with <em>Dictionary Value</em>.</li>
              <li>
                To share it with friends: tap <strong>Share → Copy iCloud Link</strong>. In the Shortcut’s ⓘ → <em>Setup</em>, add an
                Import Question on the token field first, so each friend pastes their own token when they add it.
              </li>
            </ol>
          </details>

          {!confirmRotate ? (
            <button className="btn ghost small" onClick={() => setConfirmRotate(true)}>Get a new token…</button>
          ) : (
            <div className="card warn stack">
              <p>Your current Shortcut stops working until you paste the new token into it. The new token is copied for you.</p>
              <div className="row gap">
                <button className="btn primary small" onClick={async () => { const t = await rotateShareToken(); setToken(t); setConfirmRotate(false); setCopied((await copyText(t)) ? 'yes' : 'no'); }}>Make a new token</button>
                <button className="btn ghost small" onClick={() => setConfirmRotate(false)}>Cancel</button>
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}
