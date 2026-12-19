import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
  onReset?: () => void;
  resetKey?: string;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  override componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[djr] Stage boundary caught error:', error, info.componentStack);
  }

  override render() {
    if (this.state.error) {
      return (
        <div className="act act--pending" role="alert">
          <h2 style={{ fontFamily: 'var(--font-display)', color: 'var(--gold)', margin: 0 }}>
            Squall on the Deck
          </h2>
          <p style={{ maxWidth: '34rem', textAlign: 'center', color: 'var(--ink-dim)', margin: 0 }}>
            A rogue wave struck the stage ({this.state.error.message || 'rendering interrupted'}).
          </p>
          <div style={{ display: 'flex', gap: '0.75rem' }}>
            <button
              type="button"
              className="btn btn--gold"
              onClick={() => {
                this.setState({ error: null });
                this.props.onReset?.();
              }}
            >
              ⚓ Return to Harbor
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => this.setState({ error: null })}
            >
              Retry Act
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
