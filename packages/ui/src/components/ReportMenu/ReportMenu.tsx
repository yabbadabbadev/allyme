import { useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { fetchAgentSummaryMarkdown } from '@/api/runnerClient.ts';
import { useRunner } from '@/context/RunnerContext/index.ts';
import { useDismissablePopover } from '@/hooks/useDismissablePopover.ts';
import {
  buildAgentSummaryFilename,
  copyMarkdownToClipboard,
  triggerMarkdownDownload,
} from '@/utils/agentSummary.ts';
import './ReportMenu.css';

interface SummaryCacheEntry {
  runId: string;
  markdown: string;
}

export const ReportMenu = (): ReactElement => {
  const { state, actions, meta } = useRunner();
  const [isConfirmingCleanup, setIsConfirmingCleanup] = useState<boolean>(false);
  const [isExportingSummary, setIsExportingSummary] = useState<boolean>(false);
  const summaryCacheRef = useRef<SummaryCacheEntry | null>(null);

  const popover = useDismissablePopover({
    onClose: () => setIsConfirmingCleanup(false),
  });

  const reportRunId =
    state.latestReportRunId ??
    (state.activeRunId && state.runStatus !== 'idle' && state.runStatus !== 'running'
      ? state.activeRunId
      : null);

  const isSummaryDisabled = reportRunId === null || isExportingSummary;

  const loadSummary = async (runId: string): Promise<string> => {
    if (summaryCacheRef.current?.runId === runId) {
      return summaryCacheRef.current.markdown;
    }
    const markdown = await fetchAgentSummaryMarkdown(runId);
    summaryCacheRef.current = { runId, markdown };
    return markdown;
  };

  const handleOpenFolder = async (): Promise<void> => {
    popover.close(false);
    await actions.openReportsFolder();
  };

  const handleCopySummary = async (): Promise<void> => {
    if (!reportRunId || isExportingSummary) {
      return;
    }

    setIsExportingSummary(true);
    popover.close(false);
    try {
      const markdown = await loadSummary(reportRunId);
      const copied = await copyMarkdownToClipboard(markdown);
      if (copied) {
        actions.showNotice('Copiado al portapapeles', 'success');
      } else {
        actions.showNotice('No se pudo copiar el resumen Markdown.', 'error');
      }
    } catch {
      actions.showNotice('No se pudo cargar el resumen Markdown.', 'error');
    } finally {
      setIsExportingSummary(false);
    }
  };

  const handleDownloadSummary = async (): Promise<void> => {
    if (!reportRunId || isExportingSummary) {
      return;
    }

    setIsExportingSummary(true);
    popover.close(false);
    try {
      const markdown = await loadSummary(reportRunId);
      triggerMarkdownDownload(markdown, buildAgentSummaryFilename(reportRunId));
      actions.showNotice('Resumen descargado', 'success');
    } catch {
      actions.showNotice('No se pudo cargar el resumen Markdown.', 'error');
    } finally {
      setIsExportingSummary(false);
    }
  };

  const handleConfirmCleanup = async (): Promise<void> => {
    setIsConfirmingCleanup(false);
    popover.close(false);
    summaryCacheRef.current = null;
    await actions.cleanupReports();
  };

  return (
    <div className="report-menu" ref={popover.containerRef}>
      <div className="report-menu__split" role="group" aria-label="Acciones de informe">
        <button
          type="button"
          className="report-menu__primary"
          onClick={() => void actions.openLatestReport()}
          disabled={!state.latestReportRunId || meta.isOpeningReport}
          aria-label="Abrir informe"
          title="Abrir último informe en el navegador"
        >
          <svg viewBox="0 0 16 16" width="13" height="13" fill="none" aria-hidden="true">
            <path
              d="M4.25 2.5h4.8L12.5 5.95v7.55a1 1 0 0 1-1 1h-7.25a1 1 0 0 1-1-1V3.5a1 1 0 0 1 1-1Z"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
            <path
              d="M9 2.75v3.25h3.25"
              stroke="currentColor"
              strokeWidth="1.3"
              strokeLinejoin="round"
            />
          </svg>
          <span>Informe</span>
        </button>

        <button
          ref={popover.triggerRef}
          type="button"
          className="report-menu__toggle"
          onClick={popover.toggle}
          aria-haspopup="menu"
          aria-expanded={popover.isOpen}
          aria-label="Más opciones de informe"
          title="Más opciones de informe"
        >
          <svg viewBox="0 0 16 16" width="12" height="12" fill="none" aria-hidden="true">
            <path
              d="M4.25 6.25 8 10l3.75-3.75"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </div>

      {popover.isOpen && (
        <div
          ref={popover.panelRef}
          className={
            popover.align === 'left'
              ? 'toolbar-popover toolbar-popover--align-left report-menu__dropdown'
              : 'toolbar-popover report-menu__dropdown'
          }
          role="menu"
          aria-label="Opciones de informe"
        >
          <button
            type="button"
            className="report-menu__item"
            role="menuitem"
            onClick={() => void handleOpenFolder()}
          >
            <svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
              <path
                d="M2.25 4.25a1 1 0 0 1 1-1h2.9l1.2 1.5h5.4a1 1 0 0 1 1 1v6.25a1 1 0 0 1-1 1H3.25a1 1 0 0 1-1-1V4.25Z"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
            </svg>
            <span>Abrir carpeta</span>
          </button>

          <div className="toolbar-popover__divider" role="separator" />

          <button
            type="button"
            className="report-menu__item"
            role="menuitem"
            onClick={() => void handleCopySummary()}
            disabled={isSummaryDisabled}
          >
            <svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
              <rect
                x="5.5"
                y="5"
                width="7.75"
                height="8.5"
                rx="1.25"
                stroke="currentColor"
                strokeWidth="1.35"
              />
              <path
                d="M10.5 5V3.75a1.25 1.25 0 0 0-1.25-1.25H4A1.25 1.25 0 0 0 2.75 3.75v6A1.25 1.25 0 0 0 4 11h1.5"
                stroke="currentColor"
                strokeWidth="1.35"
                strokeLinecap="round"
              />
            </svg>
            <span>Copiar resumen MD</span>
          </button>

          <button
            type="button"
            className="report-menu__item"
            role="menuitem"
            onClick={() => void handleDownloadSummary()}
            disabled={isSummaryDisabled}
          >
            <svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
              <path
                d="M8 2.5v7.5m0 0-3-3m3 3 3-3M3 12.75h10"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>Descargar .md</span>
          </button>

          <div className="toolbar-popover__divider" role="separator" />

          {isConfirmingCleanup ? (
            <div
              className="report-menu__confirm"
              role="group"
              aria-label="Confirmar limpieza de historial"
            >
              <p className="report-menu__confirm-text">
                Se eliminarán los informes antiguos según tu configuración de retención.
              </p>
              <div className="report-menu__confirm-actions">
                <button
                  type="button"
                  className="report-menu__confirm-btn report-menu__confirm-btn--danger"
                  onClick={() => void handleConfirmCleanup()}
                  disabled={meta.isCleaningReports}
                >
                  Confirmar limpieza
                </button>
                <button
                  type="button"
                  className="report-menu__confirm-btn"
                  onClick={() => setIsConfirmingCleanup(false)}
                  disabled={meta.isCleaningReports}
                >
                  Cancelar
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="report-menu__item report-menu__item--danger"
              role="menuitem"
              onClick={() => setIsConfirmingCleanup(true)}
              disabled={meta.isCleaningReports}
            >
              <svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
                <path
                  d="M3.25 4.5h9.5M6.25 4.5v-1a.75.75 0 0 1 .75-.75h2a.75.75 0 0 1 .75.75v1M4.75 4.5l.5 8a1 1 0 0 0 1 .94h3.5a1 1 0 0 0 1-.94l.5-8"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span>Limpiar historial</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
