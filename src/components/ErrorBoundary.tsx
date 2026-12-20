import { Component, type ErrorInfo, type ReactNode } from 'react';
import { api } from '@/services/api';
import { Button } from '@/components/ui';

/** Keeps one broken page from taking down the whole app, and logs the error. */
export class ErrorBoundary extends Component<{ children: ReactNode; area: string }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    void api.logError(`ui:${this.props.area}`, `${error.message}\n${info.componentStack ?? ''}`.slice(0, 4000)).catch(() => {});
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="mx-auto mt-10 max-w-lg rounded-lg border border-danger/50 bg-danger/10 p-5">
        <h2 className="font-display text-lg font-semibold">{this.props.area} hit a problem</h2>
        <p className="mt-1 text-sm text-muted">The error was written to the log. Your saved data is not affected.</p>
        <pre className="mt-3 max-h-40 overflow-auto rounded bg-panel p-2 text-xs text-muted">{this.state.error.message}</pre>
        <Button className="mt-3" onClick={() => this.setState({ error: null })}>
          Try again
        </Button>
      </div>
    );
  }
}
