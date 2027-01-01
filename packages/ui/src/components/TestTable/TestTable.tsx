import type { ReactElement } from 'react';
import type { TestCaseStatus } from '@allyme/contracts';
import { useRunner } from '@/context/RunnerContext/index.js';
import './TestTable.css';

const CASE_STATUS_LABELS: Record<TestCaseStatus, string> = {
  pending: 'Pendiente',
  running: 'Ejecutando',
  passed: 'Pasado',
  failed: 'Fallido',
  stopped: 'Detenido',
};

function formatDuration(ms: number): string {
  if (ms === 0) {
    return '—';
  }
  if (ms < 1000) {
    return `${ms} ms`;
  }
  return `${(ms / 1000).toFixed(2)} s`;
}

export const TestTable = (): ReactElement => {
  const { state, actions, meta } = useRunner();

  if (meta.isLoading) {
    return (
      <section className="test-table-panel" aria-label="Tests del plan">
        <p className="test-table-panel__empty">Cargando plan de pruebas…</p>
      </section>
    );
  }

  if (!state.selectedPlan || state.testResults.length === 0) {
    return (
      <section className="test-table-panel" aria-label="Tests del plan">
        <p className="test-table-panel__empty">No hay tests configurados en este plan.</p>
      </section>
    );
  }

  return (
    <section className="test-table-panel" aria-label="Tests del plan">
      <div className="test-table-panel__header">
        <h2 className="test-table-panel__title">{state.selectedPlan.name}</h2>
        <span className="test-table-panel__url">{state.selectedPlan.baseUrl}</span>
      </div>

      <div className="test-table-panel__scroll">
        <table className="test-table" aria-label="Lista de tests">
          <caption className="sr-only">Lista de tests del plan {state.selectedPlan.name}</caption>
          <thead>
            <tr>
              <th scope="col" className="test-table__col-status">
                Estado
              </th>
              <th scope="col">Test</th>
              <th scope="col" className="test-table__col-issues">
                Incidencias
              </th>
              <th scope="col" className="test-table__col-duration">
                Duración
              </th>
              <th scope="col" className="test-table__col-action">
                <span className="sr-only">Acciones</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {state.testResults.map((result) => {
              const planCase = state.selectedPlan?.tests.find((t) => t.id === result.testId);
              const isSelected = result.testId === state.selectedTestId;
              const violationCount = result.steps.reduce(
                (sum, step) => sum + step.violations.length,
                0,
              );

              return (
                <tr
                  key={result.testId}
                  className={
                    isSelected ? 'test-table__row test-table__row--selected' : 'test-table__row'
                  }
                >
                  <td>
                    <span className={`status-badge status-badge--${result.status}`}>
                      {CASE_STATUS_LABELS[result.status]}
                    </span>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="test-table__select-btn"
                      onClick={() => actions.selectTest(result.testId)}
                      aria-pressed={isSelected}
                    >
                      <span className="test-table__name">{result.name}</span>
                      {planCase?.description && (
                        <span className="test-table__description">{planCase.description}</span>
                      )}
                    </button>
                  </td>
                  <td className="test-table__issues">
                    {violationCount > 0 ? (
                      <span className="test-table__issue-pill">
                        {violationCount} {violationCount === 1 ? 'fallo' : 'fallos'}
                      </span>
                    ) : result.status === 'passed' ? (
                      <span className="test-table__issue-none">0</span>
                    ) : (
                      <span className="test-table__issue-muted">—</span>
                    )}
                  </td>
                  <td className="test-table__duration">{formatDuration(result.durationMs)}</td>
                  <td>
                    <button
                      type="button"
                      className="test-table__run-btn"
                      onClick={() => void actions.startRun([result.testId])}
                      disabled={meta.isRunning}
                      aria-label={`Ejecutar test: ${result.name}`}
                      title={`Ejecutar ${result.name}`}
                    >
                      <svg
                        viewBox="0 0 16 16"
                        width="12"
                        height="12"
                        fill="currentColor"
                        aria-hidden="true"
                      >
                        <path d="M4 2.75a.75.75 0 0 1 1.14-.64l8 5.25a.75.75 0 0 1 0 1.28l-8 5.25A.75.75 0 0 1 4 13.25V2.75Z" />
                      </svg>
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
};
