import React from 'react';
import { AlertTriangle, Home, RefreshCw, RotateCcw } from 'lucide-react';
import {
  attemptChunkReloadOnce,
  extractPrimaryComponentFromStack,
  isChunkLoadError,
  reportClientError,
  type DiagnosticOrigin,
} from '../lib/errorReporting';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  resetKey?: string;
  sectionName?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  friendlyMessage: string;
  errorId: string;
  origin: DiagnosticOrigin;
  componentName: string;
  isChunkError: boolean;
}

function parseFriendlyError(error: unknown): {
  friendlyMessage: string;
  origin: DiagnosticOrigin;
  isChunkError: boolean;
} {
  if (isChunkLoadError(error)) {
    return {
      friendlyMessage:
        'A newer version of B.H.G Education Consult was recently published, or a page file failed to finish loading. Reloading the page will restore the latest version immediately.',
      origin: 'chunk_load',
      isChunkError: true,
    };
  }

  const raw = error instanceof Error ? error.message : String(error || '');
  if (raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as { error?: string; operationType?: string; path?: string };
      if (parsed.error && parsed.operationType) {
        if (parsed.error.toLowerCase().includes('insufficient permissions')) {
          return {
            friendlyMessage:
              'You do not currently have permission to access this cloud classroom record. Please ensure you are signed in with the right account and try again.',
            origin: 'database',
            isChunkError: false,
          };
        }
        return {
          friendlyMessage:
            'A cloud synchronisation error occurred while updating classroom data. Please reload the page and try again.',
          origin: 'database',
          isChunkError: false,
        };
      }
    } catch {
      // Fallback below
    }
  }

  return {
    friendlyMessage:
      'An unexpected display error occurred on this page. Your account and academic records remain safe.',
    origin: 'frontend',
    isChunkError: false,
  };
}

export class AppErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  declare props: Readonly<ErrorBoundaryProps>;
  declare setState: (nextState: Partial<ErrorBoundaryState>) => void;
  state: ErrorBoundaryState = {
    hasError: false,
    friendlyMessage: '',
    errorId: '',
    origin: 'frontend',
    componentName: '',
    isChunkError: false,
  };

  constructor(props: ErrorBoundaryProps) {
    super(props);
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    const parsed = parseFriendlyError(error);
    return {
      hasError: true,
      friendlyMessage: parsed.friendlyMessage,
      origin: parsed.origin,
      isChunkError: parsed.isChunkError,
    };
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.hasError && this.props.resetKey && prevProps.resetKey !== this.props.resetKey) {
      this.setState({
        hasError: false,
        friendlyMessage: '',
        errorId: '',
        componentName: '',
        isChunkError: false,
      });
    }
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    const parsed = parseFriendlyError(error);
    const primaryComponent =
      this.props.sectionName ||
      extractPrimaryComponentFromStack(errorInfo?.componentStack) ||
      'PageShell';

    const report = reportClientError({
      origin: parsed.origin,
      component: primaryComponent,
      operation: 'react.render',
      message: error?.message || 'Unexpected React render error',
      componentStack: errorInfo?.componentStack || undefined,
    });

    this.setState({
      errorId: report.errorId,
      componentName: primaryComponent,
    });

    if (parsed.isChunkError) {
      attemptChunkReloadOnce();
    }
  }

  private handleRetry = (): void => {
    this.setState({
      hasError: false,
      friendlyMessage: '',
      errorId: '',
      componentName: '',
      isChunkError: false,
    });
  };

  private handleReload = (): void => {
    window.location.reload();
  };

  private handleGoHome = (): void => {
    this.setState({
      hasError: false,
      friendlyMessage: '',
      errorId: '',
      componentName: '',
      isChunkError: false,
    });
    window.location.assign('/');
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const originLabel =
      this.state.origin === 'chunk_load'
        ? 'Page Asset Update'
        : this.state.origin === 'database'
          ? 'Cloud Sync'
          : 'Display Component';

    return (
      <div className="min-h-[75vh] bg-brand-offwhite flex items-center justify-center px-6 py-20">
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
          {this.state.errorId && (
            <div className="bg-brand-offwhite rounded-lg border border-brand-navy/10 px-4 py-2.5 text-[11px] text-brand-navy/65 flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
              <span>
                Source: <strong className="text-brand-navy">{originLabel}</strong>
              </span>
              {this.state.componentName && (
                <span>
                  Section: <strong className="text-brand-navy">{this.state.componentName}</strong>
                </span>
              )}
              <span>
                Ref: <strong className="font-mono text-brand-navy">{this.state.errorId}</strong>
              </span>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {!this.state.isChunkError && (
              <button
                type="button"
                onClick={this.handleRetry}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-brand-gold hover:bg-brand-navy text-white text-xs font-semibold transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Try Again
              </button>
            )}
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

interface SectionErrorBoundaryProps {
  children: React.ReactNode;
  sectionName: string;
  silent?: boolean;
  resetKey?: string;
  onRetry?: () => void | Promise<void>;
}

interface SectionErrorBoundaryState {
  hasError: boolean;
  errorId: string;
}

export class SectionErrorBoundary extends React.Component<
  SectionErrorBoundaryProps,
  SectionErrorBoundaryState
> {
  declare props: Readonly<SectionErrorBoundaryProps>;
  declare setState: (nextState: Partial<SectionErrorBoundaryState>) => void;
  state: SectionErrorBoundaryState = {
    hasError: false,
    errorId: '',
  };

  constructor(props: SectionErrorBoundaryProps) {
    super(props);
  }

  static getDerivedStateFromError(): Partial<SectionErrorBoundaryState> {
    return { hasError: true };
  }

  componentDidUpdate(prevProps: SectionErrorBoundaryProps): void {
    if (this.state.hasError && this.props.resetKey && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorId: '' });
    }
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    const report = reportClientError({
      origin: isChunkLoadError(error) ? 'chunk_load' : 'frontend',
      component: this.props.sectionName,
      operation: 'section.render',
      message: error?.message || `Render failure in ${this.props.sectionName}`,
      componentStack: errorInfo?.componentStack || undefined,
    });
    this.setState({ errorId: report.errorId });
  }

  private handleReset = (): void => {
    this.setState({ hasError: false, errorId: '' });
    if (this.props.onRetry) {
      void Promise.resolve(this.props.onRetry()).catch(() => {
        // Error state handled by caller
      });
    }
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    if (this.props.silent) {
      return null;
    }

    return (
      <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center shrink-0 mt-0.5">
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-semibold text-brand-navy">
              {this.props.sectionName} could not be displayed right now
            </p>
            <p className="text-xs text-brand-navy/70">
              The rest of your portal remains available and your academic records are safe.
              {this.state.errorId ? ` (Ref: ${this.state.errorId})` : ''}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={this.handleReset}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-brand-navy hover:bg-brand-gold text-white text-xs font-semibold transition-colors shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Retry Section
        </button>
      </div>
    );
  }
}
