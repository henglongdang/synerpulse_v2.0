import { useEffect, useState } from 'react';
import { CloudOff, RefreshCw } from 'lucide-react';
import { listOutbox } from '../lib/outbox';
import { Button } from './ui';

/**
 * Shown when the app is opened (for example from the home screen) without a connection.
 * Financial data is never stored on the device, so nothing can be shown yet; entries saved
 * offline earlier are still on the device and sync on the next connected start (S4-14).
 */
export function OfflineStart({ onRetry }: { onRetry: () => void }) {
  const [pending, setPending] = useState(0);
  useEffect(() => {
    void listOutbox()
      .then((items) => setPending(items.length))
      .catch(() => undefined);
    window.addEventListener('online', onRetry);
    return () => window.removeEventListener('online', onRetry);
  }, [onRetry]);
  return (
    <main className="empty" style={{ minHeight: '100dvh', justifyContent: 'center' }}>
      <div className="empty-icon">
        <CloudOff size={22} aria-hidden />
      </div>
      <h1 style={{ fontSize: 'var(--text-lg)' }}>You’re offline</h1>
      <p>
        SynerPulse needs a connection to open, because your household’s financial data is never stored on this device. It will reload by itself when you’re back
        online.
      </p>
      {pending > 0 && (
        <p role="status">
          {pending} {pending === 1 ? 'entry' : 'entries'} saved on this device will sync then.
        </p>
      )}
      <Button size="sm" icon={<RefreshCw size={14} />} onClick={onRetry}>
        Try again
      </Button>
    </main>
  );
}
