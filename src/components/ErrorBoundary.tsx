import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const raw = error instanceof Error ? error.message : String(error ?? 'Unexpected error');
    let friendly = raw;
    if (raw.startsWith('{')) {
      try {
        const parsed = JSON.parse(raw) as { error?: string; operationType?: string; path?: string };
        if (parsed.error) {
          friendly = `${parsed.error}${parsed.path ? ` (${parsed.operationType ?? 'op'} ${parsed.path})` : ''}`;
        }
      } catch {
        // keep raw
      }
    }
    return { hasError: true, errorMessage: friendly };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error('BRAKELESS ErrorBoundary caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-full bg-stone-950 text-stone-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl bg-stone-900 border border-stone-700 p-6 shadow-2xl space-y-4">
            <h1 className="font-display text-xl font-bold text-amber-400">
              Something went wrong
            </h1>
            <p className="text-sm text-stone-300 leading-relaxed break-words">
              {this.state.errorMessage || 'An unexpected application error occurred.'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 font-display font-bold text-sm transition-colors cursor-pointer"
            >
              Reload BRAKELESS
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
