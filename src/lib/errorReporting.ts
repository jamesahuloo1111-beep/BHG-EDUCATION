export type DiagnosticOrigin = 'frontend' | 'backend' | 'database' | 'network' | 'chunk_load';

export interface ClientErrorReportInput {
  origin: DiagnosticOrigin;
  component?: string;
  operation?: string;
  endpoint?: string;
  statusCode?: number;
  message: string;
  componentStack?: string;
  route?: string;
}

export interface SanitizedClientErrorReport {
  errorId: string;
  timestamp: string;
  origin: DiagnosticOrigin;
  route: string;
  component: string;
  operation: string;
  endpoint: string;
  statusCode?: number;
  message: string;
  componentStackSummary?: string;
  viewport?: string;
}

const CHUNK_RELOAD_STORAGE_KEY = 'bhg_chunk_reload_at';
const RECENT_REPORT_WINDOW_MS = 15_000;
const recentReportFingerprints = new Map<string, number>();

export function generateErrorReferenceId(): string {
  const randomPart = Math.random().toString(36).slice(2, 6).toUpperCase();
  const timePart = Date.now().toString(36).slice(-4).toUpperCase();
  return `BHG-${timePart}-${randomPart}`;
}

export function sanitizeDiagnosticText(input: unknown, maxLength = 320): string {
  const raw = typeof input === 'string' ? input : input instanceof Error ? input.message : String(input ?? '');
  const scrubbed = raw
    // Redact Bearer tokens / JWTs
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, '[REDACTED_TOKEN]')
    // Redact password/passcode/secret key-value pairs
    .replace(/(password|passcode|secret|token|authorization|cookie)\s*[:=]\s*[^\s,;}"']+/gi, '$1=[REDACTED]')
    // Redact email addresses
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED_EMAIL]')
    // Collapse whitespace
    .replace(/\s+/g, ' ')
    .trim();

  if (scrubbed.length <= maxLength) return scrubbed;
  return `${scrubbed.slice(0, maxLength - 3)}...`;
}

export function extractPrimaryComponentFromStack(componentStack?: string): string {
  if (!componentStack) return '';
  const lines = componentStack
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  for (const line of lines) {
    const match = line.match(/^at\s+([A-Za-z0-9_$.]+)/);
    if (match && match[1] && !match[1].startsWith('AppErrorBoundary') && !match[1].startsWith('SectionErrorBoundary')) {
      return match[1];
    }
  }
  return '';
}

export function isChunkLoadError(error: unknown): boolean {
  const msg = (error instanceof Error ? `${error.name}: ${error.message}` : String(error ?? '')).toLowerCase();
  return (
    msg.includes('failed to fetch dynamically imported module') ||
    msg.includes('importing a module script failed') ||
    msg.includes('error loading dynamically imported module') ||
    msg.includes('loading chunk') ||
    msg.includes('chunkloaderror') ||
    msg.includes('unable to preload css')
  );
}

export function attemptChunkReloadOnce(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const now = Date.now();
    const prevRaw = window.sessionStorage.getItem(CHUNK_RELOAD_STORAGE_KEY);
    const prevTs = prevRaw ? Number(prevRaw) : 0;
    if (Number.isFinite(prevTs) && now - prevTs < 30_000) {
      return false;
    }
    window.sessionStorage.setItem(CHUNK_RELOAD_STORAGE_KEY, String(now));
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}

export function safeIsoString(value: string | number | Date | null | undefined): string {
  if (value === null || value === undefined || value === '') return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return d.toISOString();
  } catch {
    return '';
  }
}

export function safeDatetimeLocalValue(value: string | number | Date | null | undefined): string {
  const iso = safeIsoString(value);
  return iso ? iso.slice(0, 16) : '';
}

export function reportClientError(input: ClientErrorReportInput): SanitizedClientErrorReport {
  const errorId = generateErrorReferenceId();
  const route =
    input.route ||
    (typeof window !== 'undefined' ? `${window.location.pathname}${window.location.search ? '?...' : ''}` : '/');
  const component = sanitizeDiagnosticText(
    input.component || extractPrimaryComponentFromStack(input.componentStack) || 'UnknownComponent',
    100
  );
  const operation = sanitizeDiagnosticText(input.operation || 'render', 100);
  const endpoint = sanitizeDiagnosticText(
    (input.endpoint || '').split('?')[0],
    140
  );
  const message = sanitizeDiagnosticText(input.message || 'Unexpected client error', 300);
  const stackSummary = input.componentStack
    ? sanitizeDiagnosticText(
        input.componentStack
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean)
          .slice(0, 4)
          .join(' | '),
        260
      )
    : undefined;

  const viewport =
    typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : undefined;

  const report: SanitizedClientErrorReport = {
    errorId,
    timestamp: new Date().toISOString(),
    origin: input.origin,
    route,
    component,
    operation,
    endpoint,
    statusCode: input.statusCode,
    message,
    componentStackSummary: stackSummary,
    viewport,
  };

  // Structured console log for browser DevTools tracing
  console.error(
    `[BHG-DIAGNOSTIC] [${report.errorId}] origin=${report.origin} route=${report.route} component=${report.component} op=${report.operation}${report.endpoint ? ` endpoint=${report.endpoint}` : ''}${report.statusCode ? ` status=${report.statusCode}` : ''} message="${report.message}"`
  );

  // Deduplicate identical errors within 15 seconds so we never flood the backend
  const fingerprint = `${report.origin}|${report.route}|${report.component}|${report.endpoint}|${report.message}`;
  const now = Date.now();
  const lastSent = recentReportFingerprints.get(fingerprint) || 0;
  if (now - lastSent < RECENT_REPORT_WINDOW_MS) {
    return report;
  }
  recentReportFingerprints.set(fingerprint, now);
  if (recentReportFingerprints.size > 60) {
    const oldestKey = recentReportFingerprints.keys().next().value;
    if (oldestKey) recentReportFingerprints.delete(oldestKey);
  }

  // Never recursively report failures from the diagnostics endpoint itself
  if (typeof window !== 'undefined' && !endpoint.startsWith('/api/diagnostics/')) {
    try {
      const payload = JSON.stringify(report);
      void fetch('/api/diagnostics/client-error', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'BHG-LMS',
        },
        body: payload,
        keepalive: true,
        credentials: 'include',
      }).catch(() => {
        // Non-blocking best-effort diagnostic dispatch
      });
    } catch {
      // Ignore reporting dispatch errors
    }
  }

  return report;
}

let globalHandlersInstalled = false;

export function installGlobalErrorHandlers(): void {
  if (typeof window === 'undefined' || globalHandlersInstalled) return;
  globalHandlersInstalled = true;

  window.addEventListener('error', (event: ErrorEvent) => {
    const err = event.error;
    const message = err instanceof Error ? err.message : event.message || 'Unhandled window error';
    if (!message || message.includes('ResizeObserver loop')) return;
    const chunkErr = isChunkLoadError(err || message);
    reportClientError({
      origin: chunkErr ? 'chunk_load' : 'frontend',
      component: event.filename ? event.filename.split('/').pop() || 'window' : 'window',
      operation: 'window.onerror',
      message,
    });
    if (chunkErr) {
      attemptChunkReloadOnce();
    }
  });

  window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
    const reason = event.reason;
    const message = reason instanceof Error ? reason.message : String(reason ?? '');
    if (!message) return;
    const chunkErr = isChunkLoadError(reason);
    reportClientError({
      origin: chunkErr ? 'chunk_load' : 'frontend',
      component: 'Promise',
      operation: 'unhandledrejection',
      message,
    });
    if (chunkErr) {
      attemptChunkReloadOnce();
    }
  });
}
