export interface HttpRequestOptions {
  headers?: Record<string, string>;
  signal?: AbortSignal;
  /** Defaults to 12 s. */
  timeoutMs?: number;
}

export interface HttpJsonResponse<T> {
  status: number;
  /** Parsed body, or null when the body was empty / not JSON. */
  data: T | null;
}

/**
 * Minimal transport abstraction. The iPhone app uses `fetch` directly; the
 * Windows app routes requests through Electron's main process (no CORS, and
 * a real User-Agent) by supplying its own implementation.
 */
export interface HttpClient {
  getJson<T>(url: string, options?: HttpRequestOptions): Promise<HttpJsonResponse<T>>;
}

export class HttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly url: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export class NetworkError extends Error {
  constructor(message: string, readonly url: string) {
    super(message);
    this.name = 'NetworkError';
  }
}

export const USER_AGENT = 'Lyrix/1.0 (music lyrics app; Windows & iOS)';

function linkSignals(timeoutMs: number, outer?: AbortSignal): { signal: AbortSignal; cancel: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('timeout')), timeoutMs);
  const onAbort = () => controller.abort(outer?.reason);
  if (outer) {
    if (outer.aborted) controller.abort(outer.reason);
    else outer.addEventListener('abort', onAbort, { once: true });
  }
  return {
    signal: controller.signal,
    cancel: () => {
      clearTimeout(timer);
      outer?.removeEventListener('abort', onAbort);
    },
  };
}

export function createFetchHttpClient(fetchImpl: typeof fetch = (...args) => fetch(...args)): HttpClient {
  return {
    async getJson<T>(url: string, options: HttpRequestOptions = {}): Promise<HttpJsonResponse<T>> {
      const { signal, cancel } = linkSignals(options.timeoutMs ?? 12_000, options.signal);
      try {
        const res = await fetchImpl(url, {
          method: 'GET',
          headers: { Accept: 'application/json', ...options.headers },
          signal,
        });
        const text = await res.text();
        let data: T | null = null;
        if (text) {
          try {
            data = JSON.parse(text) as T;
          } catch {
            data = null;
          }
        }
        return { status: res.status, data };
      } catch (err) {
        if (options.signal?.aborted) throw err;
        throw new NetworkError(err instanceof Error ? err.message : String(err), url);
      } finally {
        cancel();
      }
    },
  };
}

export function isAbortError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    ('name' in err ? (err as { name: string }).name === 'AbortError' : false)
  );
}

export function buildUrl(base: string, params: Record<string, string | number | undefined | null>): string {
  const query = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
  return query ? `${base}?${query}` : base;
}
