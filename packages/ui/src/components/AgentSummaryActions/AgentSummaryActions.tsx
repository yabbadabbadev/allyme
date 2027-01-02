import { useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { fetchAgentSummaryMarkdown } from '@/api/runnerClient.ts';
import { useRunner } from '@/context/RunnerContext/index.ts';
import './AgentSummaryActions.css';

interface SummaryCacheEntry {
  runId: string;
  markdown: string;
}

interface StatusFeedback {
  message: string;
  tone: 'info' | 'error';
}

function buildDownloadFilename(runId: string): string {
  const safeId = runId.replaceAll(/[^a-zA-Z0-9._-]/g, '-').replaceAll(/-+/g, '-');
  const trimmed = safeId.replace(/^-+|-+$/g, '');
  return trimmed.length > 0 ? `allyme-resumen-${trimmed}.md` : 'agent-summary.md';
}

function fallbackCopyText(text: string): boolean {
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '-9999px';
  textarea.style.left = '-9999px';
  document.body.appendChild(textarea);
  textarea.select();
  textarea.setSelectionRange(0, text.length);

  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  } finally {
    document.body.removeChild(textarea);
  }
  return copied;
}

async function copyMarkdownToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return fallbackCopyText(text);
    }
  }
  return fallbackCopyText(text);
}

function triggerMarkdownDownload(text: string, filename: string): void {
  const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 0);
}

export const AgentSummaryActions = (): ReactElement => {
  const { state } = useRunner();
  const [isBusy, setIsBusy] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<StatusFeedback | null>(null);
  const cacheRef = useRef<SummaryCacheEntry | null>(null);
  const clearTimerRef = useRef<number | null>(null);
  const mountedRef = useRef<boolean>(true);

  const reportRunId =
    state.latestReportRunId ??
    (state.activeRunId && state.runStatus !== 'idle' && state.runStatus !== 'running'
      ? state.activeRunId
      : null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (clearTimerRef.current !== null) {
        window.clearTimeout(clearTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (cacheRef.current?.runId !== reportRunId) {
      cacheRef.current = null;
      setFeedback(null);
    }
  }, [reportRunId]);

  const showFeedback = (next: StatusFeedback): void => {
    if (!mountedRef.current) {
      return;
    }
    setFeedback(next);
    if (clearTimerRef.current !== null) {
      window.clearTimeout(clearTimerRef.current);
    }
    clearTimerRef.current = window.setTimeout(() => {
      if (mountedRef.current) {
        setFeedback((current) => (current?.message === next.message ? null : current));
      }
    }, 3000);
  };

  const loadSummary = async (runId: string): Promise<string> => {
    if (cacheRef.current?.runId === runId) {
      return cacheRef.current.markdown;
    }
    const markdown = await fetchAgentSummaryMarkdown(runId);
    cacheRef.current = { runId, markdown };
    return markdown;
  };

  const handleCopy = async (): Promise<void> => {
    if (!reportRunId || isBusy) {
      return;
    }

    setIsBusy(true);
    try {
      const markdown = await loadSummary(reportRunId);
      const copied = await copyMarkdownToClipboard(markdown);
      if (copied) {
        showFeedback({ message: 'Copiado al portapapeles', tone: 'info' });
      } else {
        showFeedback({ message: 'No se pudo copiar el resumen Markdown.', tone: 'error' });
      }
    } catch {
      showFeedback({ message: 'No se pudo cargar el resumen Markdown.', tone: 'error' });
    } finally {
      if (mountedRef.current) {
        setIsBusy(false);
      }
    }
  };

  const handleDownload = async (): Promise<void> => {
    if (!reportRunId || isBusy) {
      return;
    }

    setIsBusy(true);
    try {
      const markdown = await loadSummary(reportRunId);
      triggerMarkdownDownload(markdown, buildDownloadFilename(reportRunId));
      showFeedback({ message: 'Resumen descargado', tone: 'info' });
    } catch {
      showFeedback({ message: 'No se pudo cargar el resumen Markdown.', tone: 'error' });
    } finally {
      if (mountedRef.current) {
        setIsBusy(false);
      }
    }
  };

  const isDisabled = reportRunId === null || isBusy;

  return (
    <div className="agent-summary-actions" role="group" aria-label="Resumen Markdown para agentes">
      <button
        type="button"
        className="agent-summary-actions__btn"
        onClick={() => void handleCopy()}
        disabled={isDisabled}
      >
        Copiar resumen MD
      </button>
      <button
        type="button"
        className="agent-summary-actions__btn"
        onClick={() => void handleDownload()}
        disabled={isDisabled}
      >
        Descargar .md
      </button>
      <span
        className={
          feedback?.tone === 'error'
            ? 'agent-summary-actions__status agent-summary-actions__status--error'
            : 'agent-summary-actions__status'
        }
        role="status"
        aria-live="polite"
      >
        {feedback?.message ?? ''}
      </span>
    </div>
  );
};
