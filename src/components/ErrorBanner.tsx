import { AlertTriangle, X } from 'lucide-react';
import type { SessionError } from '../types/session';

interface ErrorBannerProps {
  error: SessionError;
  onDismiss?: () => void;
  className?: string;
}

export function ErrorBanner({ error, onDismiss, className = '' }: ErrorBannerProps) {
  return (
    <div
      role="alert"
      className={`flex items-start gap-3 rounded-lg border border-rose-500/40 bg-rose-950/50 px-4 py-3 text-rose-100 ${className}`}
    >
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-rose-100">{error.title}</p>
        <p className="mt-0.5 text-sm leading-relaxed text-rose-200/90">{error.message}</p>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Cerrar mensaje de error"
          className="rounded-md p-1 text-rose-300 transition-colors hover:bg-rose-900/60 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-400"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
