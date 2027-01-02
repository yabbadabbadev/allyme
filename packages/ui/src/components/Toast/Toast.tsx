import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import type { NoticeTone } from '@/context/RunnerContext/context.ts';
import './Toast.css';

export interface ToastProps {
  message: string | null;
  tone?: NoticeTone;
  onDismiss: () => void;
  durationMs?: number;
}

const DEFAULT_DURATION_MS = 4500;

export const Toast = ({
  message,
  tone = 'success',
  onDismiss,
  durationMs = DEFAULT_DURATION_MS,
}: ToastProps): ReactElement | null => {
  const [isPaused, setIsPaused] = useState<boolean>(false);

  useEffect(() => {
    if (!message || isPaused) {
      return;
    }

    const timer = window.setTimeout(() => {
      onDismiss();
    }, durationMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [message, isPaused, durationMs, onDismiss]);

  if (!message) {
    return null;
  }

  return (
    <div
      className={tone === 'error' ? 'toast toast--error' : 'toast'}
      role="status"
      aria-live="polite"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
    >
      <span className="toast__icon" aria-hidden="true">
        {tone === 'error' ? (
          <svg viewBox="0 0 16 16" width="15" height="15" fill="none">
            <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.5" />
            <path d="M8 4.75v3.75" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            <circle cx="8" cy="11.25" r="0.8" fill="currentColor" />
          </svg>
        ) : (
          <svg viewBox="0 0 16 16" width="15" height="15" fill="none">
            <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.5" />
            <path
              d="M5.25 8.1 7.1 9.95l3.65-3.8"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </span>
      <span className="toast__message">{message}</span>
      <button
        type="button"
        className="toast__close"
        onClick={onDismiss}
        aria-label="Cerrar aviso"
        title="Cerrar aviso"
      >
        <svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
          <path
            d="M4.25 4.25l7.5 7.5M11.75 4.25l-7.5 7.5"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      </button>
    </div>
  );
};
