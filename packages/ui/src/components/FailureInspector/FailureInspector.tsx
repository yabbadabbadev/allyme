import { useState } from 'react';
import type { ChangeEvent, CSSProperties, ReactElement } from 'react';
import type { A11yImpact, A11yViolation, StepStatus, TestCaseStatus } from '@allyme/contracts';
import { useRunner } from '@/context/RunnerContext/index.js';
import './FailureInspector.css';

// DEC-002: Explicaciones localizadas de axe-core + evidencia visual antes/después sin LLM embebido.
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
  const { state, actions } = useRunner();
  const [compareMode, setCompareMode] = useState<CompareMode>('slider');
  const [sliderPosition, setSliderPosition] = useState<number>(50);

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
  const clipStyle: CSSProperties = {
    clipPath: `inset(0 ${100 - sliderPosition}% 0 0)`,
  };
  const dividerStyle: CSSProperties = {
    left: `${sliderPosition}%`,
  };

  const handleSliderChange = (event: ChangeEvent<HTMLInputElement>): void => {
    setSliderPosition(Number(event.target.value));
  };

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
                  <div className="slider-compare">
                    <div className="slider-compare__viewport">
                      <img
                        src={afterSrc}
                        alt={`Captura después: ${activeStep.label}`}
                        className="slider-compare__img"
                      />
                      <div className="slider-compare__overlay" style={clipStyle}>
                        <img
                          src={beforeSrc}
                          alt={`Captura antes: ${activeStep.label}`}
                          className="slider-compare__img"
                        />
                      </div>
                      <div
                        className="slider-compare__divider"
                        style={dividerStyle}
                        aria-hidden="true"
                      >
                        <span className="slider-compare__handle" />
                      </div>
                      <span className="slider-compare__badge slider-compare__badge--before">
                        Antes
                      </span>
                      <span className="slider-compare__badge slider-compare__badge--after">
                        Después
                      </span>
                    </div>
                    <label className="slider-compare__control">
                      <span className="sr-only">Deslizador comparativa antes y después</span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={sliderPosition}
                        onChange={handleSliderChange}
                        aria-label="Deslizador comparativa antes y después"
                        className="slider-compare__range"
                      />
                    </label>
                  </div>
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
