import { useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { fetchTestAgentSummaryMarkdown } from '@/api/runnerClient.ts';
import { useRunner } from '@/context/RunnerContext/index.ts';
import {
  buildTestAgentSummaryFilename,
  copyMarkdownToClipboard,
  triggerMarkdownDownload,
} from '@/utils/agentSummary.ts';

interface TestSummaryActionsProps {
  runId: string | null;
  testId: string;
  testName: string;
  enabled: boolean;
}

export const TestSummaryActions = ({
  runId,
  testId,
  testName,
  enabled,
}: TestSummaryActionsProps): ReactElement => {
  const { state, actions } = useRunner();
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const summaryCacheRef = useRef<Map<string, string>>(new Map());
  const activeRunIdRef = useRef<string | null>(runId);
  const previousRunIdRef = useRef<string | null>(runId);

  useEffect(() => {
    activeRunIdRef.current = runId;
    if (previousRunIdRef.current !== runId || state.latestReportRunId === null) {
      summaryCacheRef.current.clear();
    }
    previousRunIdRef.current = runId;
  }, [runId, state.latestReportRunId]);

  const isDisabled = !enabled || runId === null || isExporting;

  const loadSummary = async (targetRunId: string, targetTestId: string): Promise<string> => {
    const cacheKey = `${targetRunId}::${targetTestId}`;
    const cached = summaryCacheRef.current.get(cacheKey);
    if (cached !== undefined) {
      return cached;
    }

    const markdown = await fetchTestAgentSummaryMarkdown(targetRunId, targetTestId);
    if (activeRunIdRef.current === targetRunId) {
      summaryCacheRef.current.set(cacheKey, markdown);
    }
    return markdown;
  };

  const handleCopy = async (): Promise<void> => {
    if (!enabled || runId === null || isExporting) {
      return;
    }

    setIsExporting(true);
    try {
      const markdown = await loadSummary(runId, testId);
      const copied = await copyMarkdownToClipboard(markdown);
      if (copied) {
        actions.showNotice('Copiado al portapapeles', 'success');
      } else {
        actions.showNotice('No se pudo copiar el resumen Markdown.', 'error');
      }
    } catch {
      actions.showNotice('No se pudo cargar el resumen Markdown.', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const handleDownload = async (): Promise<void> => {
    if (!enabled || runId === null || isExporting) {
      return;
    }

    setIsExporting(true);
    try {
      const markdown = await loadSummary(runId, testId);
      triggerMarkdownDownload(markdown, buildTestAgentSummaryFilename(runId, testId));
      actions.showNotice('Resumen descargado', 'success');
    } catch {
      actions.showNotice('No se pudo cargar el resumen Markdown.', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="inspector-md-actions" role="group" aria-label="Resumen Markdown del test">
      <button
        type="button"
        className="inspector-md-actions__btn"
        onClick={() => void handleCopy()}
        disabled={isDisabled}
        aria-label={`Copiar MD de ${testName}`}
        title={`Copiar resumen Markdown de ${testName}`}
      >
        <svg viewBox="0 0 16 16" width="16" height="16" fill="none" aria-hidden="true">
          <rect
            x="5.5"
            y="5"
            width="7.75"
            height="8.5"
            rx="1.25"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <path
            d="M10.5 5V3.75a1.25 1.25 0 0 0-1.25-1.25H4A1.25 1.25 0 0 0 2.75 3.75v6A1.25 1.25 0 0 0 4 11h1.5"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
        <span>Copiar MD</span>
      </button>

      <button
        type="button"
        className="inspector-md-actions__btn"
        onClick={() => void handleDownload()}
        disabled={isDisabled}
        aria-label={`Descargar .md de ${testName}`}
        title={`Descargar resumen Markdown de ${testName}`}
      >
        <svg viewBox="0 0 16 16" width="16" height="16" fill="none" aria-hidden="true">
          <path
            d="M8 2.5v7.5m0 0-3-3m3 3 3-3M3 12.75h10"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <span>Descargar .md</span>
      </button>
    </div>
  );
};
