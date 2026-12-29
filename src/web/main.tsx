import { Component, render, type ComponentChildren } from 'preact';
import { App } from './app';

interface BoundaryState {
  error: Error | null;
}

class ErrorBoundary extends Component<{ children: ComponentChildren }, BoundaryState> {
  state: BoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }

  componentDidCatch(error: Error): void {
    console.error('pantok_crash', error);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="feed-empty" style={{ position: 'fixed' }}>
          <h3>Something went wrong</h3>
          <p style={{ fontFamily: 'monospace', fontSize: '11px', opacity: 0.7 }}>{String(this.state.error.message || this.state.error).slice(0, 160)}</p>
          <button className="btn btn-primary" onClick={() => window.location.reload()}>Reload</button>
        </div>
      );
    }
    return this.props.children;
  }
}

const root = document.getElementById('root');
if (root) {
  render(
    <ErrorBoundary>
      <App />
    </ErrorBoundary>,
    root,
  );
}

if ('serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => undefined));
}
