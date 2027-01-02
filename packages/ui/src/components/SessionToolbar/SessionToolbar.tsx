import { useState } from 'react';
import type { ChangeEvent, ReactElement } from 'react';
import { McpPopover } from '@/components/McpPopover/index.ts';
import { ReportMenu } from '@/components/ReportMenu/index.ts';
import { SessionMenu } from '@/components/SessionMenu/index.ts';
import { SettingsModal } from '@/components/SettingsModal/index.ts';
import { useRunner } from '@/context/RunnerContext/index.ts';
import './SessionToolbar.css';

export const SessionToolbar = (): ReactElement => {
  const { state, actions, meta } = useRunner();
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);

  const handlePlanChange = (event: ChangeEvent<HTMLSelectElement>): void => {
    actions.selectPlan(event.target.value);
  };

  return (
    <header className="session-toolbar" aria-label="Barra principal de allyme">
      <div className="session-toolbar__left">
        <div className="session-toolbar__brand">
          <span className="session-toolbar__logo" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none">
              <rect x="2" y="2" width="20" height="20" rx="5.5" fill="#1d4ed8" />
              <path
                d="M7.5 12.5L10.5 15.5L16.5 9"
                stroke="#ffffff"
                strokeWidth="2.3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          <h1 className="session-toolbar__heading">allyme</h1>
        </div>

        {state.plans.length > 1 && (
          <div className="session-toolbar__plan">
            <label htmlFor="plan-selector" className="sr-only">
              Plan
            </label>
            <select
              id="plan-selector"
              className="session-toolbar__select"
              value={state.selectedPlanId ?? ''}
              onChange={handlePlanChange}
              disabled={meta.isRunning}
              title={state.selectedPlan?.name}
            >
              {state.plans.map((plan) => (
                <option key={plan.id} value={plan.id}>
                  {plan.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div className="session-toolbar__right">
        {meta.isRunning ? (
          <button
            type="button"
            className="session-toolbar__primary session-toolbar__primary--stop"
            onClick={() => void actions.stopRun()}
            disabled={meta.isStopping}
            aria-label="Detener ejecución"
          >
            <svg viewBox="0 0 16 16" width="12" height="12" fill="currentColor" aria-hidden="true">
              <rect x="3" y="3" width="10" height="10" rx="2" />
            </svg>
            <span>{meta.isStopping ? 'Deteniendo…' : 'Detener'}</span>
          </button>
        ) : (
          <button
            type="button"
            className="session-toolbar__primary"
            onClick={() => void actions.startRun()}
            disabled={meta.isLoading || !state.selectedPlan}
            aria-label="Reproducir todos los tests"
          >
            <svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor" aria-hidden="true">
              <path d="M4 2.75a.75.75 0 0 1 1.14-.64l8 5.25a.75.75 0 0 1 0 1.28l-8 5.25A.75.75 0 0 1 4 13.25V2.75Z" />
            </svg>
            <span>Reproducir</span>
          </button>
        )}

        <span className="session-toolbar__divider" aria-hidden="true" />

        <SessionMenu />
        <McpPopover />
        <ReportMenu />

        <button
          type="button"
          className="session-toolbar__icon-btn"
          onClick={() => setIsSettingsOpen(true)}
          aria-label="Ajustes"
          title="Ajustes"
        >
          <svg viewBox="0 0 16 16" width="16" height="16" fill="none" aria-hidden="true">
            <path
              d="M6.8 2.25h2.4l.35 1.5c.36.12.7.29 1 .5l1.45-.58 1.2 2.08-1.1 1.08c.05.23.07.47.07.72s-.02.49-.07.72l1.1 1.08-1.2 2.08-1.45-.58c-.3.21-.64.38-1 .5l-.35 1.5H6.8l-.35-1.5a4.5 4.5 0 0 1-1-.5l-1.45.58-1.2-2.08 1.1-1.08a4.6 4.6 0 0 1 0-1.44L2.8 5.75 4 3.67l1.45.58c.3-.21.64-.38 1-.5l.35-1.5Z"
              stroke="currentColor"
              strokeWidth="1.35"
              strokeLinejoin="round"
            />
            <circle cx="8" cy="7.55" r="2" stroke="currentColor" strokeWidth="1.35" />
          </svg>
        </button>
      </div>

      <SettingsModal isOpen={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} />
    </header>
  );
};
