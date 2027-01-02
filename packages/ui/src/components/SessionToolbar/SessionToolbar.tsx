import { useState } from 'react';
import type { ChangeEvent, ReactElement } from 'react';
import { SettingsModal } from '@/components/SettingsModal/index.ts';
import { useRunner } from '@/context/RunnerContext/index.ts';
import './SessionToolbar.css';

export const SessionToolbar = (): ReactElement => {
  const { state, actions, meta } = useRunner();
  const [copied, setCopied] = useState<boolean>(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);

  const handleModeChange = (event: ChangeEvent<HTMLSelectElement>): void => {
    const value = event.target.value;
    if (value === 'ephemeral' || value === 'persistent') {
      actions.setSessionMode(value);
    }
  };

  const handlePlanChange = (event: ChangeEvent<HTMLSelectElement>): void => {
    actions.selectPlan(event.target.value);
  };

  const handleCopyMcpUrl = async (): Promise<void> => {
    if (!state.mcpUrl || !navigator.clipboard) {
      return;
    }

    try {
      await navigator.clipboard.writeText(state.mcpUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <header className="session-toolbar" aria-label="Barra de sesión y conexión MCP">
      <div className="session-toolbar__brand">
        <span className="session-toolbar__logo" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none">
            <rect x="2.5" y="2.5" width="19" height="19" rx="5" fill="#1d4ed8" />
            <path
              d="M7.5 12.5L10.5 15.5L16.5 9"
              stroke="#ffffff"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
        <div className="session-toolbar__titles">
          <h1 className="session-toolbar__heading">allyme</h1>
          <span className="session-toolbar__subtitle">Auditoría visual de accesibilidad</span>
        </div>
      </div>

      <div className="session-toolbar__controls">
        {state.plans.length > 1 && (
          <div className="session-toolbar__field">
            <label htmlFor="plan-selector" className="session-toolbar__label">
              Plan
            </label>
            <select
              id="plan-selector"
              className="session-toolbar__select"
              value={state.selectedPlanId ?? ''}
              onChange={handlePlanChange}
              disabled={meta.isRunning}
            >
              {state.plans.map((plan) => (
                <option key={plan.id} value={plan.id}>
                  {plan.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="session-toolbar__field">
          <label htmlFor="session-mode-select" className="session-toolbar__label">
            Modo de sesión
          </label>
          <select
            id="session-mode-select"
            className="session-toolbar__select"
            value={state.sessionMode}
            onChange={handleModeChange}
            disabled={meta.isRunning}
          >
            <option value="ephemeral">Efímera (pública)</option>
            <option value="persistent">Persistente (borrador)</option>
          </select>
        </div>

        <button
          type="button"
          className="session-toolbar__session-btn"
          onClick={() => void actions.openSession()}
          disabled={meta.isOpeningSession || meta.isRunning}
        >
          {meta.isOpeningSession ? 'Abriendo sesión…' : 'Abrir sesión persistente'}
        </button>

        {state.mcpUrl && (
          <div className="session-toolbar__mcp" role="region" aria-label="Servidor MCP local">
            <span className="session-toolbar__mcp-dot" aria-hidden="true" />
            <span className="session-toolbar__mcp-label">MCP</span>
            <code className="session-toolbar__mcp-url">{state.mcpUrl}</code>
            <button
              type="button"
              className="session-toolbar__copy-btn"
              onClick={() => void handleCopyMcpUrl()}
              aria-label="Copiar URL del servidor MCP"
            >
              {copied ? 'Copiado' : 'Copiar'}
            </button>
          </div>
        )}
        <button
          type="button"
          className="session-toolbar__settings-btn"
          onClick={() => setIsSettingsOpen(true)}
        >
          Ajustes
        </button>
      </div>

      {state.sessionMessage && (
        <p className="session-toolbar__notice" role="status" aria-live="polite">
          {state.sessionMessage}
        </p>
      )}

      <SettingsModal isOpen={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} />
    </header>
  );
};
