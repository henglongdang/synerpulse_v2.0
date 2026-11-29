import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { reportClientError } from '../lib/errorReporting';
import { Button } from './ui';

/** Last line of defence: a rendering error shows a way out instead of a blank page, and is reported. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    const withComponents = new Error(error.message);
    withComponents.name = error.name;
    withComponents.stack = `${error.stack ?? ''}\n--- components ---${info.componentStack ?? ''}`;
    reportClientError('render', withComponents);
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="empty" role="alert" style={{ minHeight: '100dvh', justifyContent: 'center' }}>
        <div className="empty-icon" style={{ background: 'var(--crit-100)', color: 'var(--crit-600)' }}>
          <AlertTriangle size={22} aria-hidden />
        </div>
        <h1 style={{ fontSize: 'var(--text-lg)' }}>Something went wrong</h1>
        <p>This screen hit an unexpected error. Your data is safe on the server. Reloading usually fixes it.</p>
        <Button size="sm" icon={<RefreshCw size={14} />} onClick={() => window.location.reload()}>
          Reload
        </Button>
      </main>
    );
  }
}
