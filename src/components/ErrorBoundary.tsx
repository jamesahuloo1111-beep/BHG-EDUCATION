import React from 'react';
import { AlertTriangle, Home, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  friendlyMessage: string;
}

function parseFriendlyErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error || '');
  if (raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as { error?: string; operationType?: string; path?: string };
      if (parsed.error && parsed.operationType) {
        if (parsed.error.toLowerCase().includes('insufficient permissions')) {
          return 'You do not currently have permission to access this cloud classroom record. Please ensure you are signed in with the right account and try again.';
        }
        return 'A cloud synchronisation error occurred while updating classroom data. Please reload the page and try again.';
      }
    } catch {
      // Fallback to generic message below
    }
  }
  return 'An unexpected display error occurred on this page. Your account and academic records remain safe.';
}

export class AppErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  declare props: Readonly<ErrorBoundaryProps>;
  declare setState: (nextState: Partial<ErrorBoundaryState>) => void;
  state: ErrorBoundaryState = {
    hasError: false,
    friendlyMessage: '',
  };

  constructor(props: ErrorBoundaryProps) {
    super(props);
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      friendlyMessage: parseFriendlyErrorMessage(error),
    };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    console.error('B.H.G Application ErrorBoundary caught error:', error, errorInfo?.componentStack);
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  private handleGoHome = (): void => {
    this.setState({ hasError: false, friendlyMessage: '' });
    window.location.assign('/');
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-brand-offwhite flex items-center justify-center px-6 py-16">
        <div className="max-w-lg w-full bg-white rounded-2xl border border-brand-navy/10 shadow-sm p-8 sm:p-10 text-center space-y-5">
          <div className="w-12 h-12 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-gold">
              B.H.G Education Consult
            </p>
            <h1 className="font-serif text-2xl sm:text-3xl font-bold text-brand-navy">
              Something went wrong
            </h1>
            <p className="text-sm text-brand-navy/70 leading-relaxed">
              {this.state.friendlyMessage}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-brand-navy hover:bg-brand-gold text-white text-xs font-semibold transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reload Page
            </button>
            <button
              type="button"
              onClick={this.handleGoHome}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-brand-navy/20 hover:border-brand-gold text-brand-navy text-xs font-semibold transition-colors"
            >
              <Home className="w-3.5 h-3.5" />
              Back to Homepage
            </button>
          </div>
        </div>
      </div>
    );
  }
}
