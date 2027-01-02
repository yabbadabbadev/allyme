import { useState } from 'react';
import type { ReactElement } from 'react';
import type { A11yImpact, A11yViolation, StepStatus, TestCaseStatus } from '@allyme/contracts';
import { BeforeAfterCompare } from '@/components/BeforeAfterCompare/index.ts';
import { useRunner } from '@/context/RunnerContext/index.ts';
import './FailureInspector.css';

type CompareMode = 'slider' | 'side-by-side';

const IMPACT_LABELS: Record<A11yImpact, string> = {
  critical: 'Crítico',
  serious: 'Serio',
  moderate: 'Moderado',
  minor: 'Menor',
};

const CASE_STATUS_LABELS: Record<TestCaseStatus, string> = {
  pending: 'Pendiente',
  running: 'Ejecutando',
  passed: 'Pasado',
  failed: 'Fallido',
  stopped: 'Detenido',
};

const STEP_STATUS_LABELS: Record<StepStatus, string> = {
  passed: 'Pasado',
  failed: 'Fallido',
  skipped: 'Omitido',
};

function formatDuration(ms: number): string {
  if (ms < 1000) {
    return `${ms} ms`;
  }
  return `${(ms / 1000).toFixed(2)} s`;
}

function renderViolationCard(violation: A11yViolation, index: number): ReactElement {
  return (
    <li key={`${violation.id}-${violation.selector}-${index}`} className="violation-card">
      <div className="violation-card__header">
        <span className={`impact-badge impact-badge--${violation.impact}`}>
          {IMPACT_LABELS[violation.impact]}
        </span>
        <h4 className="violation-card__title">{violation.help}</h4>
      </div>
      <p className="violation-card__description">{violation.description}</p>
      <div className="violation-card__meta">
        <div className="violation-card__tags" aria-label="Criterios WCAG">
          {violation.wcagTags.map((tag) => (
            <span key={tag} className="wcag-tag">
              {tag}
            </span>
          ))}
        </div>
        <div className="violation-card__selector">
          <span className="violation-card__meta-label">Elemento:</span>
          <code>{violation.selector}</code>
          {violation.boundingBox && (
            <span className="violation-card__bounds">
              ({Math.round(violation.boundingBox.width)}×{Math.round(violation.boundingBox.height)}{' '}
              px)
            </span>
          )}
        </div>
      </div>
      <a
        href={violation.helpUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="violation-card__link"
      >
        Ver guía de accesibilidad ({violation.id})
      </a>
    </li>
  );
}

export const FailureInspector = (): ReactElement => {
  const { state, actions, meta } = useRunner();
  const [compareMode, setCompareMode] = useState<CompareMode>('slider');

  const selectedTest =
    state.testResults.find((item) => item.testId === state.selectedTestId) ?? state.testResults[0];

  if (!selectedTest) {
    return (
      <section className="failure-inspector" aria-label="Inspector de resultados">
        <p className="failure-inspector__empty">
          Selecciona un test de la tabla para revisar sus pasos y evidencias.
        </p>
      </section>
    );
  }

  const activeStep = selectedTest.steps[state.selectedStepIndex] ?? selectedTest.steps[0];
  const beforeSrc = activeStep?.beforeScreenshotPath;
  const afterSrc = activeStep?.afterScreenshotPath;
  const hasBothScreenshots = Boolean(beforeSrc && afterSrc);

  return (
    <section className="failure-inspector" aria-label="Inspector de fallos y evidencias">
      <header className="failure-inspector__header">
        <div className="failure-inspector__heading-group">
          <h2 className="failure-inspector__title">{selectedTest.name}</h2>
          <span className={`status-badge status-badge--${selectedTest.status}`}>
            {CASE_STATUS_LABELS[selectedTest.status]}
          </span>
        </div>
        {selectedTest.durationMs > 0 && (
          <span className="failure-inspector__duration">
            {formatDuration(selectedTest.durationMs)}
          </span>
        )}
      </header>

      {selectedTest.steps.length === 0 ? (
        <div className="failure-inspector__placeholder">
          <p>
            {selectedTest.status === 'running'
              ? 'Ejecutando pasos en el navegador… las capturas aparecerán en tiempo real.'
              : selectedTest.status === 'stopped'
                ? 'La ejecución se detuvo antes de completar pasos grabados.'
                : 'Pulsa Reproducir para ejecutar este test y generar capturas antes/después, vídeo e informe de accesibilidad.'}
          </p>
        </div>
      ) : (
        <div className="failure-inspector__content">
          <div className="step-timeline-block">
            <div className="step-timeline-bar">
              <div className="step-timeline-bar__meta">
                <span className="step-timeline-bar__label">Pasos</span>
                <span className="step-timeline-bar__counter" aria-live="polite">
                  Paso {Math.min(state.selectedStepIndex + 1, selectedTest.steps.length)} de{' '}
                  {selectedTest.steps.length}
                </span>
              </div>
              <div className="step-stepper" role="group" aria-label="Navegación de pasos">
                <button
                  type="button"
                  className="step-stepper__btn"
                  onClick={actions.rewindStep}
                  disabled={!meta.canRewind}
                  aria-label="Rebobinar al primer paso"
                  title="Rebobinar al primer paso"
                >
                  <svg
                    viewBox="0 0 16 16"
                    width="13"
                    height="13"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <path d="M3 2.5a.75.75 0 0 1 .75.75v9.5a.75.75 0 0 1-1.5 0v-9.5A.75.75 0 0 1 3 2.5Zm9.86.24a.75.75 0 0 1 .39.66v9.2a.75.75 0 0 1-1.16.63L5.2 8.63a.75.75 0 0 1 0-1.26l6.89-4.6a.75.75 0 0 1 .77-.03Z" />
                  </svg>
                </button>
                <button
                  type="button"
                  className="step-stepper__btn"
                  onClick={actions.previousStep}
                  disabled={!meta.canPreviousStep}
                  aria-label="Paso anterior"
                  title="Paso anterior"
                >
                  <svg
                    viewBox="0 0 16 16"
                    width="13"
                    height="13"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <path d="M9.78 3.22a.75.75 0 0 1 0 1.06L6.06 8l3.72 3.72a.75.75 0 1 1-1.06 1.06L4.47 8.53a.75.75 0 0 1 0-1.06l4.25-4.25a.75.75 0 0 1 1.06 0Z" />
                  </svg>
                </button>
                <button
                  type="button"
                  className="step-stepper__btn"
                  onClick={actions.nextStep}
                  disabled={!meta.canNextStep}
                  aria-label="Paso siguiente"
                  title="Paso siguiente"
                >
                  <svg
                    viewBox="0 0 16 16"
                    width="13"
                    height="13"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <path d="M6.22 3.22a.75.75 0 0 1 1.06 0l4.25 4.25a.75.75 0 0 1 0 1.06l-4.25 4.25a.75.75 0 0 1-1.06-1.06L9.94 8 6.22 4.28a.75.75 0 0 1 0-1.06Z" />
                  </svg>
                </button>
              </div>
            </div>

            <nav className="step-timeline" aria-label="Pasos ejecutados">
              {selectedTest.steps.map((step, index) => {
                const isCurrent = index === state.selectedStepIndex;
                return (
                  <button
                    key={step.stepId}
                    type="button"
                    className={
                      isCurrent
                        ? `step-pill step-pill--${step.status} step-pill--active`
                        : `step-pill step-pill--${step.status}`
                    }
                    onClick={() => actions.selectStep(index)}
                    aria-current={isCurrent ? 'step' : undefined}
                  >
                    <span className="step-pill__index">{index + 1}</span>
                    <span className="step-pill__label">{step.label}</span>
                    <span className="sr-only"> ({STEP_STATUS_LABELS[step.status]})</span>
                  </button>
                );
              })}
            </nav>
          </div>

          {activeStep && (
            <div className="inspector-section">
              <div className="inspector-section__header">
                <h3 className="inspector-section__title">Comparativa antes y después</h3>
                <div className="compare-toggle" role="group" aria-label="Modo de comparativa">
                  <button
                    type="button"
                    className={
                      compareMode === 'slider'
                        ? 'compare-toggle__btn compare-toggle__btn--active'
                        : 'compare-toggle__btn'
                    }
                    onClick={() => setCompareMode('slider')}
                    aria-pressed={compareMode === 'slider'}
                  >
                    Deslizador
                  </button>
                  <button
                    type="button"
                    className={
                      compareMode === 'side-by-side'
                        ? 'compare-toggle__btn compare-toggle__btn--active'
                        : 'compare-toggle__btn'
                    }
                    onClick={() => setCompareMode('side-by-side')}
                    aria-pressed={compareMode === 'side-by-side'}
                  >
                    Lado a lado
                  </button>
                </div>
              </div>

              {hasBothScreenshots && beforeSrc && afterSrc ? (
                compareMode === 'slider' ? (
                  <BeforeAfterCompare
                    beforeSrc={beforeSrc}
                    afterSrc={afterSrc}
                    label={activeStep.label}
                  />
                ) : (
                  <div className="side-compare">
                    <figure className="side-compare__frame">
                      <figcaption className="side-compare__caption">Antes</figcaption>
                      <img
                        src={beforeSrc}
                        alt={`Captura antes: ${activeStep.label}`}
                        className="side-compare__img"
                      />
                    </figure>
                    <figure className="side-compare__frame">
                      <figcaption className="side-compare__caption">Después</figcaption>
                      <img
                        src={afterSrc}
                        alt={`Captura después: ${activeStep.label}`}
                        className="side-compare__img"
                      />
                    </figure>
                  </div>
                )
              ) : (
                <p className="failure-inspector__empty-media">
                  Este paso no tiene capturas comparativas disponibles.
                </p>
              )}
            </div>
          )}

          {activeStep && (
            <div className="inspector-section">
              <h3 className="inspector-section__title">
                Accesibilidad (WCAG) y resultado del paso
              </h3>

              {activeStep.errorMessage && (
                <p className="inspector-callout inspector-callout--error" role="alert">
                  {activeStep.errorMessage}
                </p>
              )}

              {activeStep.violations.length > 0 ? (
                <ul className="violation-list" aria-label="Incumplimientos de accesibilidad">
                  {activeStep.violations.map((violation, index) =>
                    renderViolationCard(violation, index),
                  )}
                </ul>
              ) : (
                <p className="inspector-callout inspector-callout--passed">
                  No se detectaron incumplimientos de accesibilidad en este paso.
                </p>
              )}
            </div>
          )}

          {selectedTest.videoPath && (
            <div className="inspector-section">
              <h3 className="inspector-section__title">Vídeo de la ejecución</h3>
              <video
                className="inspector-video"
                src={selectedTest.videoPath}
                controls
                preload="none"
                aria-label={`Vídeo de la ejecución: ${selectedTest.name}`}
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
};
