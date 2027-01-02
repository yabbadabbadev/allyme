import { useState } from 'react';
import type { ReactElement } from 'react';
import { AgentSummaryActions } from '@/components/AgentSummaryActions/index.ts';
import { useRunner } from '@/context/RunnerContext/index.ts';
import type { UiRunStatus } from '@/context/RunnerContext/index.ts';
import './PlaybackControls.css';

const STATUS_LABELS: Record<UiRunStatus, string> = {
  idle: 'En espera',
  running: 'Ejecutando',
  passed: 'Pasado',
  failed: 'Fallido',
  stopped: 'Detenido',
};

function formatDuration(ms: number): string {
  if (ms < 1000) {
    return `${ms} ms`;
  }
  return `${(ms / 1000).toFixed(2)} s`;
}

export const PlaybackControls = (): ReactElement => {
  const { state, actions, meta } = useRunner();
  const [isConfirmingCleanup, setIsConfirmingCleanup] = useState<boolean>(false);

  const selectedTest =
    state.testResults.find((item) => item.testId === state.selectedTestId) ?? state.testResults[0];
  const stepCount = selectedTest?.steps.length ?? 0;

  const passedCount = state.testResults.filter((item) => item.status === 'passed').length;
  const failedCount = state.testResults.filter((item) => item.status === 'failed').length;
  const pendingCount = state.testResults.filter((item) => item.status === 'pending').length;
  const totalCount = state.testResults.length;

  return (
    <section className="playback-controls" aria-label="Controles de reproducción y resumen">
      <div className="playback-controls__actions">
        <button
          type="button"
          className="playback-controls__btn playback-controls__btn--play"
          onClick={() => void actions.startRun()}
          disabled={meta.isLoading || meta.isRunning || !state.selectedPlan}
          aria-label="Reproducir todos los tests"
        >
          <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
            <path d="M4 2.75a.75.75 0 0 1 1.14-.64l8 5.25a.75.75 0 0 1 0 1.28l-8 5.25A.75.75 0 0 1 4 13.25V2.75Z" />
          </svg>
          <span>Reproducir</span>
        </button>

        <button
          type="button"
          className="playback-controls__btn playback-controls__btn--stop"
          onClick={() => void actions.stopRun()}
          disabled={!meta.isRunning || meta.isStopping}
          aria-label="Detener ejecución"
        >
          <svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor" aria-hidden="true">
            <rect x="3" y="3" width="10" height="10" rx="2" />
          </svg>
          <span>Detener</span>
        </button>

        <span className="playback-controls__divider" aria-hidden="true" />

        <button
          type="button"
          className="playback-controls__btn"
          onClick={actions.rewindStep}
          disabled={!meta.canRewind}
          aria-label="Rebobinar al primer paso"
        >
          <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
            <path d="M3 2.5a.75.75 0 0 1 .75.75v9.5a.75.75 0 0 1-1.5 0v-9.5A.75.75 0 0 1 3 2.5Zm9.86.24a.75.75 0 0 1 .39.66v9.2a.75.75 0 0 1-1.16.63L5.2 8.63a.75.75 0 0 1 0-1.26l6.89-4.6a.75.75 0 0 1 .77-.03Z" />
          </svg>
          <span>Rebobinar</span>
        </button>

        <button
          type="button"
          className="playback-controls__btn"
          onClick={actions.previousStep}
          disabled={!meta.canPreviousStep}
          aria-label="Paso anterior"
        >
          <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
            <path d="M9.78 3.22a.75.75 0 0 1 0 1.06L6.06 8l3.72 3.72a.75.75 0 1 1-1.06 1.06L4.47 8.53a.75.75 0 0 1 0-1.06l4.25-4.25a.75.75 0 0 1 1.06 0Z" />
          </svg>
          <span>Paso anterior</span>
        </button>

        <button
          type="button"
          className="playback-controls__btn"
          onClick={actions.nextStep}
          disabled={!meta.canNextStep}
          aria-label="Paso siguiente"
        >
          <span>Paso siguiente</span>
          <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
            <path d="M6.22 3.22a.75.75 0 0 1 1.06 0l4.25 4.25a.75.75 0 0 1 0 1.06l-4.25 4.25a.75.75 0 0 1-1.06-1.06L9.94 8 6.22 4.28a.75.75 0 0 1 0-1.06Z" />
          </svg>
        </button>

        {stepCount > 0 && (
          <span className="playback-controls__step-indicator" aria-live="polite">
            Paso {Math.min(state.selectedStepIndex + 1, stepCount)} de {stepCount}
          </span>
        )}

        <span className="playback-controls__divider" aria-hidden="true" />

        <button
          type="button"
          className="playback-controls__btn"
          onClick={() => void actions.openLatestReport()}
          disabled={!state.latestReportRunId || meta.isOpeningReport}
        >
          Abrir informe
        </button>

        <button
          type="button"
          className="playback-controls__btn"
          onClick={() => void actions.openReportsFolder()}
        >
          Abrir carpeta
        </button>

        {isConfirmingCleanup ? (
          <span
            className="playback-controls__cleanup-confirm"
            role="group"
            aria-label="Confirmar limpieza"
          >
            <button
              type="button"
              className="playback-controls__btn playback-controls__btn--stop"
              onClick={() => {
                setIsConfirmingCleanup(false);
                void actions.cleanupReports();
              }}
              disabled={meta.isCleaningReports}
            >
              Confirmar limpieza
            </button>
            <button
              type="button"
              className="playback-controls__btn"
              onClick={() => setIsConfirmingCleanup(false)}
              disabled={meta.isCleaningReports}
            >
              Cancelar
            </button>
          </span>
        ) : (
          <button
            type="button"
            className="playback-controls__btn"
            onClick={() => setIsConfirmingCleanup(true)}
            disabled={meta.isCleaningReports}
          >
            Limpiar historial
          </button>
        )}
      </div>

      <div className="playback-controls__summary">
        <span className={`status-badge status-badge--${state.runStatus}`}>
          {STATUS_LABELS[state.runStatus]}
        </span>
        <dl className="playback-controls__stats">
          <div className="playback-controls__stat">
            <dt>Total</dt>
            <dd>{totalCount}</dd>
          </div>
          <div className="playback-controls__stat playback-controls__stat--passed">
            <dt>Pasados</dt>
            <dd>{passedCount}</dd>
          </div>
          <div className="playback-controls__stat playback-controls__stat--failed">
            <dt>Fallidos</dt>
            <dd>{failedCount}</dd>
          </div>
          <div className="playback-controls__stat">
            <dt>Pendientes</dt>
            <dd>{pendingCount}</dd>
          </div>
          <div className="playback-controls__stat">
            <dt>Duración</dt>
            <dd>{formatDuration(state.durationMs)}</dd>
          </div>
        </dl>
        <AgentSummaryActions />
      </div>

      {state.reportsMessage && (
        <p className="playback-controls__notice" role="status" aria-live="polite">
          {state.reportsMessage}
        </p>
      )}
    </section>
  );
};
