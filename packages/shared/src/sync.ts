import { applySyncResponse, collectChanges } from './library';
import type { Store } from './store';
import type { AuthResponse, LibraryState, Session, SyncRequest, SyncResponse, User } from './types';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function normalizeServerUrl(url: string): string {
  let u = url.trim();
  if (!u) return '';
  if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
  return u.replace(/\/+$/, '');
}

/** Typed client for the Lyrix sync server (see /server). */
export class SyncClient {
  readonly baseUrl: string;

  constructor(
    baseUrl: string,
    private fetchImpl: typeof fetch = (...args) => fetch(...args),
  ) {
    this.baseUrl = normalizeServerUrl(baseUrl);
  }

  private async request<T>(method: string, path: string, body?: unknown, token?: string): Promise<T> {
    if (!this.baseUrl) throw new ApiError('No sync server configured', 0, 'no_server');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method,
        headers: {
          Accept: 'application/json',
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
    } catch (err) {
      throw new ApiError(
        controller.signal.aborted ? 'The sync server did not respond in time' : 'Could not reach the sync server',
        0,
        'network',
      );
    } finally {
      clearTimeout(timer);
    }
    const text = await res.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    if (!res.ok) {
      const err = (json as { error?: { message?: string; code?: string } } | null)?.error;
      throw new ApiError(err?.message ?? `Request failed (${res.status})`, res.status, err?.code ?? 'http_error');
    }
    return json as T;
  }

  health(): Promise<{ ok: boolean; name: string; version: string }> {
    return this.request('GET', '/health');
  }

  register(input: { email: string; password: string; displayName?: string }): Promise<AuthResponse> {
    return this.request('POST', '/v1/auth/register', input);
  }

  login(input: { email: string; password: string }): Promise<AuthResponse> {
    return this.request('POST', '/v1/auth/login', input);
  }

  me(token: string): Promise<{ user: User }> {
    return this.request('GET', '/v1/me', undefined, token);
  }

  updateProfile(token: string, input: { displayName: string }): Promise<{ user: User }> {
    return this.request('PATCH', '/v1/me', input, token);
  }

  deleteAccount(token: string): Promise<{ ok: true }> {
    return this.request('DELETE', '/v1/me', undefined, token);
  }

  sync(token: string, body: SyncRequest): Promise<SyncResponse> {
    return this.request('POST', '/v1/sync', body, token);
  }
}

export type SyncStatus =
  | { state: 'signed-out' }
  | { state: 'idle'; lastSyncedAt: number | null }
  | { state: 'syncing'; lastSyncedAt: number | null }
  | { state: 'error'; lastSyncedAt: number | null; message: string; offline: boolean };

export interface SyncEngineOptions {
  library: Store<LibraryState>;
  getSession: () => Session | null;
  /** Called when the server rejects the token (expired / account deleted). */
  onUnauthorized?: () => void;
  fetchImpl?: typeof fetch;
  /** Debounce after local edits before pushing (ms). */
  debounceMs?: number;
  /** Background pull interval (ms). */
  intervalMs?: number;
}

/**
 * Keeps the local library and the account in step: pushes dirty entities,
 * pulls remote changes since the last cursor, merges with last-write-wins.
 * Works offline — edits queue up as dirty ids and flush on the next sync.
 */
export class SyncEngine {
  private status: SyncStatus = { state: 'signed-out' };
  private listeners = new Set<(s: SyncStatus) => void>();
  private inflight: Promise<void> | null = null;
  private again = false;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private interval: ReturnType<typeof setInterval> | null = null;
  private unsubscribe: (() => void) | null = null;
  private lastDirtyRef: LibraryState['dirty'] | null = null;

  constructor(private options: SyncEngineOptions) {}

  getStatus(): SyncStatus {
    return this.status;
  }

  subscribe(listener: (s: SyncStatus) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private setStatus(status: SyncStatus) {
    this.status = status;
    for (const l of this.listeners) l(status);
  }

  /** Begin watching the library for edits and syncing in the background. */
  start(): void {
    this.stop();
    const { library } = this.options;
    this.lastDirtyRef = library.getState().dirty;
    this.unsubscribe = library.subscribe((state) => {
      if (state.dirty !== this.lastDirtyRef) {
        this.lastDirtyRef = state.dirty;
        if (state.dirty.favorites.length + state.dirty.playlists.length > 0) this.schedule();
      }
    });
    this.interval = setInterval(() => void this.sync(), this.options.intervalMs ?? 90_000);
    this.refreshIdleStatus();
    void this.sync();
  }

  stop(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    if (this.interval) clearInterval(this.interval);
    this.interval = null;
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = null;
  }

  refreshIdleStatus(): void {
    const session = this.options.getSession();
    if (!session) this.setStatus({ state: 'signed-out' });
    else if (this.status.state !== 'syncing') this.setStatus({ state: 'idle', lastSyncedAt: this.options.library.getState().lastSyncedAt });
  }

  private schedule() {
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => void this.sync(), this.options.debounceMs ?? 1500);
  }

  /** Run a sync now. Concurrent calls coalesce into one follow-up run. */
  sync(): Promise<void> {
    if (this.inflight) {
      this.again = true;
      return this.inflight;
    }
    this.inflight = this.run().finally(() => {
      this.inflight = null;
      if (this.again) {
        this.again = false;
        void this.sync();
      }
    });
    return this.inflight;
  }

  private async run(): Promise<void> {
    const session = this.options.getSession();
    const { library } = this.options;
    if (!session) {
      this.setStatus({ state: 'signed-out' });
      return;
    }
    const lastSyncedAt = library.getState().lastSyncedAt;
    this.setStatus({ state: 'syncing', lastSyncedAt });
    const client = new SyncClient(session.serverUrl, this.options.fetchImpl);
    const before = library.getState();
    const pushed = collectChanges(before);
    try {
      const res = await client.sync(session.token, { since: before.cursor, changes: pushed });
      // The session may have changed while the request was in flight.
      if (this.options.getSession()?.token !== session.token) return;
      library.setState((s) => applySyncResponse(s, pushed, res.changes, res.cursor));
      this.setStatus({ state: 'idle', lastSyncedAt: library.getState().lastSyncedAt });
      if (res.hasMore) this.again = true;
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      if (apiErr?.status === 401) {
        this.options.onUnauthorized?.();
        this.setStatus({ state: 'signed-out' });
        return;
      }
      this.setStatus({
        state: 'error',
        lastSyncedAt,
        message: err instanceof Error ? err.message : 'Sync failed',
        offline: apiErr?.code === 'network',
      });
    }
  }
}
