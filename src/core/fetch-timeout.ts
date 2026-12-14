// A request that never answers would keep a sync job running until the workflow is
// killed, and the run would stay "running". Every request without its own signal gets one.
export const FETCH_TIMEOUT_MS = 30_000;

export function withTimeout(base: typeof fetch, ms = FETCH_TIMEOUT_MS): typeof fetch {
  return ((input: RequestInfo | URL, init?: RequestInit) =>
    base(input, init?.signal ? init : { ...init, signal: AbortSignal.timeout(ms) })) as typeof fetch;
}
