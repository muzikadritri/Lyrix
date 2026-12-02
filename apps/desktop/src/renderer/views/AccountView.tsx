import { ApiError, formatRelative, initials, isValidEmail, normalizeServerUrl, passwordProblem, pendingChangeCount } from '@lyrix/shared';
import { useStore, useSyncStatus } from '@lyrix/shared/react';
import { useState } from 'react';
import { Button, Segmented, Spinner, TextField } from '../components/Controls';
import { Check, Cloud, CloudOff, Heart, ListMusic, LogOut, Monitor, RefreshCw, Trash } from '../components/Icons';
import { ConfirmDialog } from '../components/Overlays';
import { core } from '../lib/core';
import { nav } from '../lib/nav';
import { toast } from '../lib/toast';

function describeAuthError(err: unknown, mode: 'signin' | 'signup'): string {
  if (err instanceof ApiError) {
    if (err.code === 'network' || err.status === 0) return "Can't reach that server. Check the address and that it's running.";
    if (err.code === 'no_server') return 'Enter your sync server address first.';
    if (err.status === 401) return 'That email and password don’t match.';
    if (err.status === 409) return 'An account with this email already exists — sign in instead.';
    if (err.status === 429) return 'Too many attempts. Wait a minute and try again.';
    return err.message;
  }
  return mode === 'signin' ? 'Sign-in failed. Try again.' : 'Could not create the account.';
}

function SignedOut() {
  const savedServer = useStore(core.settings, (s) => s.syncServerUrl);
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [server, setServer] = useState(savedServer);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [test, setTest] = useState<{ ok: boolean; message: string } | null>(null);
  const [testing, setTesting] = useState(false);

  const emailError = email && !isValidEmail(email) ? 'Enter a valid email address.' : null;
  const pwError = mode === 'signup' && password ? passwordProblem(password) : null;
  const canSubmit = Boolean(normalizeServerUrl(server) && isValidEmail(email) && password && !pwError && !busy);

  const submit = async () => {
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    try {
      const user =
        mode === 'signin'
          ? await core.signIn({ email, password, serverUrl: server })
          : await core.signUp({ email, password, displayName: name || email.split('@')[0], serverUrl: server });
      toast(mode === 'signin' ? `Welcome back, ${user.displayName}` : `Account created — welcome, ${user.displayName}`, { tone: 'success' });
      setPassword('');
    } catch (err) {
      setError(describeAuthError(err, mode));
    } finally {
      setBusy(false);
    }
  };

  const testServer = async () => {
    setTesting(true);
    setTest(await core.testServer(server));
    setTesting(false);
  };

  return (
    <div className="account-grid">
      <div className="account-pitch">
        <span className="eyebrow">Lyrix account</span>
        <h2>Your songs, on every screen.</h2>
        <ul className="pitch-list">
          <li>
            <Heart size={18} /> Favorites follow you from this PC to your iPhone
          </li>
          <li>
            <ListMusic size={18} /> Playlists stay in sync, edits merge automatically
          </li>
          <li>
            <CloudOff size={18} /> Works offline — changes upload when you're back
          </li>
          <li>
            <Monitor size={18} /> Free and private: use your own sync server, or host it right here (Settings → Host sync on this PC)
          </li>
        </ul>
      </div>

      <form
        className="auth-card"
        data-testid="auth-form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <Segmented
          label="Account mode"
          value={mode}
          onChange={(m) => {
            setMode(m);
            setError(null);
          }}
          options={[
            { value: 'signin', label: 'Sign in' },
            { value: 'signup', label: 'Create account' },
          ]}
        />
        <TextField
          label="Sync server"
          placeholder="http://192.168.1.20:8787"
          value={server}
          onChange={(e) => {
            setServer(e.target.value);
            setTest(null);
          }}
          hint={test ? undefined : 'The address of your Lyrix sync server.'}
          error={test && !test.ok ? test.message : null}
          spellCheck={false}
          trailing={
            <button type="button" className="field-action" onClick={() => void testServer()} disabled={!server.trim() || testing}>
              {testing ? <Spinner size={14} /> : test?.ok ? <Check size={14} /> : 'Test'}
            </button>
          }
        />
        {test?.ok && <div className="field-success">{test.message}</div>}
        {mode === 'signup' && <TextField label="Name" placeholder="How should we greet you?" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} autoComplete="name" />}
        <TextField label="Email" type="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} error={emailError} autoComplete="email" data-testid="auth-email" />
        <TextField
          label="Password"
          type="password"
          placeholder={mode === 'signup' ? 'At least 8 characters' : '••••••••'}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={pwError}
          autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
          data-testid="auth-password"
        />
        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}
        <Button variant="primary" size="lg" type="submit" disabled={!canSubmit} data-testid="auth-submit">
          {busy ? <Spinner size={16} /> : mode === 'signin' ? 'Sign in' : 'Create account'}
        </Button>
        <p className="auth-foot">You can keep using Lyrix without an account — everything is saved on this PC.</p>
      </form>
    </div>
  );
}

function SignedIn() {
  const session = useStore(core.session)!;
  const status = useSyncStatus(core.sync);
  const pending = useStore(core.library, pendingChangeCount);
  const counts = useStore(core.library, (s) => ({
    fav: Object.values(s.favorites).filter((f) => !f.deleted).length,
    pl: Object.values(s.playlists).filter((p) => !p.deleted).length,
  }));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmOut, setConfirmOut] = useState(false);

  const statusLine =
    status.state === 'syncing'
      ? 'Syncing now…'
      : status.state === 'error'
        ? status.offline
          ? `Offline — ${pending} change${pending === 1 ? '' : 's'} waiting to upload`
          : status.message
        : `Last synced ${formatRelative(status.state === 'idle' ? status.lastSyncedAt : null)}`;

  return (
    <div className="account-signed-in">
      <div className="profile-card">
        <span className="avatar avatar-lg">{initials(session.user.displayName)}</span>
        <div className="profile-text">
          <h2>{session.user.displayName}</h2>
          <p>{session.user.email}</p>
          <p className="profile-server">
            <Cloud size={14} /> {session.serverUrl}
          </p>
        </div>
      </div>

      <div className="sync-card" data-testid="sync-status">
        <div className={`sync-dot is-${status.state}`} />
        <div className="sync-text">
          <span className="sync-title">{status.state === 'error' ? 'Sync paused' : 'Sync is on'}</span>
          <span className="sync-sub">{statusLine}</span>
        </div>
        <Button variant="secondary" icon={status.state === 'syncing' ? <Spinner size={14} /> : <RefreshCw size={15} />} disabled={status.state === 'syncing'} onClick={() => void core.syncNow()} data-testid="sync-now">
          Sync now
        </Button>
      </div>

      <div className="stat-row">
        <button className="stat" onClick={() => nav.push({ name: 'library', tab: 'favorites' })}>
          <span className="stat-num">{counts.fav}</span>
          <span className="stat-label">Favorites</span>
        </button>
        <button className="stat" onClick={() => nav.push({ name: 'library', tab: 'playlists' })}>
          <span className="stat-num">{counts.pl}</span>
          <span className="stat-label">Playlists</span>
        </button>
        <div className="stat">
          <span className="stat-num">{pending}</span>
          <span className="stat-label">Waiting to sync</span>
        </div>
      </div>

      <div className="account-actions">
        <Button variant="secondary" icon={<LogOut size={15} />} onClick={() => setConfirmOut(true)} data-testid="sign-out">
          Sign out
        </Button>
        <Button variant="ghost" className="is-danger-text" icon={<Trash size={15} />} onClick={() => setConfirmDelete(true)}>
          Delete account
        </Button>
      </div>

      <ConfirmDialog
        open={confirmOut}
        onClose={() => setConfirmOut(false)}
        title="Sign out?"
        description="Your favorites and playlists stay on this PC. Sign in again any time to resume syncing."
        confirmLabel="Sign out"
        onConfirm={() => {
          void core.signOut({ keepLocal: true });
          toast('Signed out');
        }}
      />
      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Delete your account?"
        description="This permanently removes your account and synced data from the server. Your library stays on this PC."
        confirmLabel="Delete account"
        danger
        onConfirm={() => {
          core.deleteAccount().then(
            () => toast('Account deleted'),
            (err) => toast(err instanceof Error ? err.message : 'Could not delete the account', { tone: 'error' }),
          );
        }}
      />
    </div>
  );
}

export function AccountView() {
  const session = useStore(core.session);
  return (
    <div className="page account" data-testid="view-account">
      <header className="page-header">
        <div>
          <h1>Account</h1>
          <p className="page-sub">{session ? 'Signed in — your library syncs automatically.' : 'Sign in to sync favorites and playlists with Lyrix on iPhone.'}</p>
        </div>
      </header>
      {session ? <SignedIn /> : <SignedOut />}
    </div>
  );
}
