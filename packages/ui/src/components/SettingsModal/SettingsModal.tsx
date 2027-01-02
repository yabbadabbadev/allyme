import { useEffect, useState } from 'react';
import type { FormEvent, ReactElement } from 'react';
import { useRunner } from '@/context/RunnerContext/index.ts';
import './SettingsModal.css';

export interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const DEFAULT_MAX_RUNS = 20;
const DEFAULT_MAX_AGE_DAYS = 14;

const getDesktopFolderPicker = (): (() => Promise<string | null>) | null => {
  if (typeof window === 'undefined') {
    return null;
  }
  const bridge = (window as unknown as Record<string, unknown>)['allymeDesktop'];
  if (typeof bridge !== 'object' || bridge === null || Array.isArray(bridge)) {
    return null;
  }
  const picker = (bridge as Record<string, unknown>)['pickReportsFolder'];
  return typeof picker === 'function' ? (picker as () => Promise<string | null>) : null;
};

const SettingsModalDialog = ({ onClose }: { onClose: () => void }): ReactElement => {
  const { state, actions, meta } = useRunner();
  const [reportsDir, setReportsDir] = useState<string>(state.settings?.reportsDir ?? '');
  const [maxRuns, setMaxRuns] = useState<string>(
    String(state.settings?.retention.maxRuns ?? DEFAULT_MAX_RUNS),
  );
  const [maxAgeDays, setMaxAgeDays] = useState<string>(
    String(state.settings?.retention.maxAgeDays ?? DEFAULT_MAX_AGE_DAYS),
  );
  const [localError, setLocalError] = useState<string | null>(null);

  const pickReportsFolder = getDesktopFolderPicker();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  const handlePickFolder = async (): Promise<void> => {
    if (!pickReportsFolder) {
      return;
    }
    const picked = await pickReportsFolder();
    if (picked) {
      setReportsDir(picked);
      setLocalError(null);
    }
  };

  const handleRestoreDefaults = (): void => {
    if (state.settings?.defaultReportsDir) {
      setReportsDir(state.settings.defaultReportsDir);
    }
    setMaxRuns(String(DEFAULT_MAX_RUNS));
    setMaxAgeDays(String(DEFAULT_MAX_AGE_DAYS));
    setLocalError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setLocalError(null);

    const parsedRuns = Number(maxRuns);
    const parsedDays = Number(maxAgeDays);
    if (reportsDir.trim().length === 0) {
      setLocalError('La carpeta de informes es obligatoria.');
      return;
    }
    if (!Number.isInteger(parsedRuns) || parsedRuns < 1 || parsedRuns > 500) {
      setLocalError('El máximo de ejecuciones debe ser un entero entre 1 y 500.');
      return;
    }
    if (!Number.isInteger(parsedDays) || parsedDays < 1 || parsedDays > 365) {
      setLocalError('Los días de retención deben ser un entero entre 1 y 365.');
      return;
    }

    const result = await actions.saveSettings({
      reportsDir: reportsDir.trim(),
      retention: {
        maxRuns: parsedRuns,
        maxAgeDays: parsedDays,
      },
    });
    if (result.ok) {
      onClose();
      return;
    }
    setLocalError(result.message);
  };

  return (
    <div className="settings-modal__backdrop" role="presentation">
      <div
        className="settings-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
      >
        <header className="settings-modal__header">
          <h2 id="settings-modal-title" className="settings-modal__title">
            Ajustes de informes y retención
          </h2>
          <button
            type="button"
            className="settings-modal__close"
            onClick={onClose}
            aria-label="Cerrar"
          >
            Cerrar
          </button>
        </header>

        <form className="settings-modal__form" onSubmit={(event) => void handleSubmit(event)}>
          <div className="settings-modal__field">
            <label htmlFor="settings-reports-dir" className="settings-modal__label">
              Carpeta de informes
            </label>
            <div className="settings-modal__dir-row">
              <input
                id="settings-reports-dir"
                type="text"
                className="settings-modal__input"
                value={reportsDir}
                onChange={(event) => setReportsDir(event.target.value)}
                disabled={meta.isSavingSettings}
              />
              {pickReportsFolder && (
                <button
                  type="button"
                  className="settings-modal__btn"
                  onClick={() => void handlePickFolder()}
                  disabled={meta.isSavingSettings}
                >
                  Elegir…
                </button>
              )}
            </div>
          </div>

          <div className="settings-modal__grid">
            <div className="settings-modal__field">
              <label htmlFor="settings-max-runs" className="settings-modal__label">
                Máximo de ejecuciones
              </label>
              <input
                id="settings-max-runs"
                type="number"
                min={1}
                max={500}
                step={1}
                className="settings-modal__input"
                value={maxRuns}
                onChange={(event) => setMaxRuns(event.target.value)}
                disabled={meta.isSavingSettings}
              />
            </div>

            <div className="settings-modal__field">
              <label htmlFor="settings-max-days" className="settings-modal__label">
                Días de retención
              </label>
              <input
                id="settings-max-days"
                type="number"
                min={1}
                max={365}
                step={1}
                className="settings-modal__input"
                value={maxAgeDays}
                onChange={(event) => setMaxAgeDays(event.target.value)}
                disabled={meta.isSavingSettings}
              />
            </div>
          </div>

          {localError && (
            <p className="settings-modal__error" role="alert">
              {localError}
            </p>
          )}

          <footer className="settings-modal__footer">
            <button
              type="button"
              className="settings-modal__btn"
              onClick={handleRestoreDefaults}
              disabled={meta.isSavingSettings}
            >
              Restaurar valores por defecto
            </button>
            <div className="settings-modal__footer-actions">
              <button
                type="button"
                className="settings-modal__btn"
                onClick={onClose}
                disabled={meta.isSavingSettings}
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="settings-modal__btn settings-modal__btn--primary"
                disabled={meta.isSavingSettings}
              >
                {meta.isSavingSettings ? 'Guardando…' : 'Guardar'}
              </button>
            </div>
          </footer>
        </form>
      </div>
    </div>
  );
};

export const SettingsModal = ({ isOpen, onClose }: SettingsModalProps): ReactElement | null => {
  if (!isOpen) {
    return null;
  }
  return <SettingsModalDialog onClose={onClose} />;
};
