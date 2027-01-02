import type { ReactElement } from 'react';
import type { SessionMode } from '@/api/runnerClient.ts';
import { useRunner } from '@/context/RunnerContext/index.ts';
import { useDismissablePopover } from '@/hooks/useDismissablePopover.ts';
import './SessionMenu.css';

const MODE_LABELS: Record<SessionMode, string> = {
  ephemeral: 'Pública',
  persistent: 'Borrador',
};

const MODE_OPTIONS: Array<{ value: SessionMode; title: string; description: string }> = [
  {
    value: 'ephemeral',
    title: 'Efímera (pública)',
    description: 'Abre un navegador limpio, sin cookies ni sesión iniciada.',
  },
  {
    value: 'persistent',
    title: 'Persistente (borrador)',
    description: 'Conserva tu inicio de sesión local para páginas privadas.',
  },
];

export const SessionMenu = (): ReactElement => {
  const { state, actions, meta } = useRunner();
  const popover = useDismissablePopover();

  const currentLabel = MODE_LABELS[state.sessionMode];
  const isPersistent = state.sessionMode === 'persistent';

  const handleOpenPersistent = async (): Promise<void> => {
    popover.close(false);
    await actions.openSession();
  };

  return (
    <div className="session-menu" ref={popover.containerRef}>
      <button
        ref={popover.triggerRef}
        type="button"
        className={
          isPersistent
            ? 'toolbar-chip session-menu__trigger session-menu__trigger--persistent'
            : 'toolbar-chip session-menu__trigger'
        }
        onClick={popover.toggle}
        aria-haspopup="dialog"
        aria-expanded={popover.isOpen}
        aria-label={`Sesión: ${currentLabel}`}
        title={`Modo de sesión: ${currentLabel}`}
        disabled={meta.isRunning}
      >
        <span className="toolbar-chip__icon" aria-hidden="true">
          {isPersistent ? (
            <svg viewBox="0 0 16 16" width="13" height="13" fill="none">
              <rect
                x="3.25"
                y="7"
                width="9.5"
                height="6.25"
                rx="1.5"
                stroke="currentColor"
                strokeWidth="1.4"
              />
              <path
                d="M5.5 7V5.25a2.5 2.5 0 0 1 5 0V7"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
              />
            </svg>
          ) : (
            <svg viewBox="0 0 16 16" width="13" height="13" fill="none">
              <circle cx="8" cy="8" r="5.75" stroke="currentColor" strokeWidth="1.4" />
              <path
                d="M2.5 8h11M8 2.25c1.6 1.55 2.4 3.55 2.4 5.75S9.6 12.2 8 13.75M8 2.25C6.4 3.8 5.6 5.8 5.6 8s.8 4.2 2.4 5.75"
                stroke="currentColor"
                strokeWidth="1.2"
              />
            </svg>
          )}
        </span>
        <span>{currentLabel}</span>
        <svg
          className="toolbar-chip__chevron"
          viewBox="0 0 16 16"
          width="12"
          height="12"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M4.25 6.25 8 10l3.75-3.75"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {popover.isOpen && (
        <div
          ref={popover.panelRef}
          className={
            popover.align === 'left'
              ? 'toolbar-popover toolbar-popover--align-left session-menu__popover'
              : 'toolbar-popover session-menu__popover'
          }
          role="dialog"
          aria-label="Sesión"
        >
          <div className="toolbar-popover__header">
            <h2 className="toolbar-popover__title">Modo de sesión</h2>
          </div>

          <div className="session-menu__options" role="radiogroup" aria-label="Modo de sesión">
            {MODE_OPTIONS.map((option) => {
              const checked = state.sessionMode === option.value;
              return (
                <label
                  key={option.value}
                  className={
                    checked
                      ? 'session-menu__option session-menu__option--active'
                      : 'session-menu__option'
                  }
                >
                  <input
                    type="radio"
                    name="session-mode"
                    value={option.value}
                    checked={checked}
                    disabled={meta.isRunning}
                    onChange={() => actions.setSessionMode(option.value)}
                    className="session-menu__radio"
                  />
                  <span className="session-menu__option-text">
                    <span className="session-menu__option-title">{option.title}</span>
                    <span className="session-menu__option-desc">{option.description}</span>
                  </span>
                </label>
              );
            })}
          </div>

          <div className="toolbar-popover__divider" />

          <button
            type="button"
            className="session-menu__open-btn"
            onClick={() => void handleOpenPersistent()}
            disabled={meta.isOpeningSession || meta.isRunning}
          >
            {meta.isOpeningSession ? 'Abriendo sesión…' : 'Abrir sesión persistente'}
          </button>
        </div>
      )}
    </div>
  );
};
