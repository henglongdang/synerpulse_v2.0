import { ApiError } from './api';

/**
 * Sends uncaught browser errors to the API (`POST /api/client-errors`), where they are written to
 * the server log. A free host offers no other error tracking. Reports hold only the message, a
 * short stack and the page path, never form contents or financial data. Production builds only,
 * at most a few per page load, and each distinct message once.
 */
const MAX_REPORTS = 5;
const seen = new Set<string>();

export type ClientErrorKind = 'error' | 'unhandledrejection' | 'render';

export function reportClientError(kind: ClientErrorKind, error: unknown): void {
  if (!import.meta.env.PROD) return;
  // API failures (offline, validation, 5xx) are already handled in the UI and logged by the server.
  if (error instanceof ApiError) return;
  const message = (error instanceof Error ? `${error.name}: ${error.message}` : String(error ?? 'Unknown error')).slice(0, 500);
  if (seen.has(message) || seen.size >= MAX_REPORTS) return;
  seen.add(message);
  const stack = error instanceof Error ? error.stack?.slice(0, 4000) : undefined;
  void fetch('/api/client-errors', {
    method: 'POST',
    keepalive: true,
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'synerpulse' },
    body: JSON.stringify({ kind, message, stack, path: window.location.pathname.slice(0, 200) }),
  }).catch(() => undefined);
}

export function installGlobalErrorReporting(): void {
  window.addEventListener('error', (e) => reportClientError('error', e.error ?? e.message));
  window.addEventListener('unhandledrejection', (e) => reportClientError('unhandledrejection', e.reason));
}
