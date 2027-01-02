import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import type { RunnerEvent, ServerEvent, TestCaseResult, TestPlan } from '@allyme/contracts';
import {
  cleanupReports as requestCleanupReports,
  fetchPlans,
  fetchRunResult,
  fetchSettings,
  openPersistentSession,
  openReport as requestOpenReport,
  openReportsFolder as requestOpenReportsFolder,
  startRun as requestStartRun,
  stopRun as requestStopRun,
  subscribeServerEvents,
  updateSettings as requestUpdateSettings,
} from '@/api/runnerClient.ts';
import type { AppSettingsPayload, SessionMode, UpdateSettingsRequest } from '@/api/runnerClient.ts';
import { RunnerContext } from '@/context/RunnerContext/context.ts';
import type {
  NoticeTone,
  RunnerContextValue,
  UiRunStatus,
} from '@/context/RunnerContext/context.ts';

interface RunnerProviderProps {
  children: ReactNode;
}

const RECONNECT_BACKOFF_MS = [1000, 2000, 5000] as const;

function createInitialResults(plan: TestPlan | null): TestCaseResult[] {
  if (!plan) {
    return [];
  }

  return plan.tests.map((testCase) => ({
    testId: testCase.id,
    name: testCase.name,
    status: 'pending',
    durationMs: 0,
    steps: [],
  }));
}

function getPreferredStepIndex(testCase: TestCaseResult | undefined): number {
  if (!testCase || testCase.steps.length === 0) {
    return 0;
  }

  const firstFailedIndex = testCase.steps.findIndex(
    (step) => step.status === 'failed' || step.violations.length > 0,
  );
  if (firstFailedIndex >= 0) {
    return firstFailedIndex;
  }

  return testCase.steps.length - 1;
}

function calculateTotalDuration(results: TestCaseResult[]): number {
  return results.reduce((total, item) => total + item.durationMs, 0);
}

function sleepWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise<void>((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = (): void => {
      window.clearTimeout(timer);
      resolve();
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function mergeResultsWithPlan(previous: TestCaseResult[], plan: TestPlan): TestCaseResult[] {
  return plan.tests.map((testCase) => {
    const existing = previous.find((item) => item.testId === testCase.id);
    if (existing) {
      return { ...existing, name: testCase.name };
    }
    return {
      testId: testCase.id,
      name: testCase.name,
      status: 'pending',
      durationMs: 0,
      steps: [],
    };
  });
}

export const RunnerProvider = ({ children }: RunnerProviderProps): ReactElement => {
  const [plans, setPlans] = useState<TestPlan[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [mcpUrl, setMcpUrl] = useState<string>('');
  const [sessionMode, setSessionModeState] = useState<SessionMode>('ephemeral');
  const [sessionMessage, setSessionMessage] = useState<string | null>(null);
  const [settings, setSettings] = useState<AppSettingsPayload | null>(null);
  const [latestReportRunId, setLatestReportRunId] = useState<string | null>(null);
  const [reportsMessage, setReportsMessage] = useState<string | null>(null);
  const [noticeTone, setNoticeTone] = useState<NoticeTone>('success');
  const [runStatus, setRunStatus] = useState<UiRunStatus>('idle');
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<TestCaseResult[]>([]);
  const [selectedTestId, setSelectedTestId] = useState<string | null>(null);
  const [selectedStepIndex, setSelectedStepIndex] = useState<number>(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isStopping, setIsStopping] = useState<boolean>(false);
  const [isOpeningSession, setIsOpeningSession] = useState<boolean>(false);
  const [isOpeningReport, setIsOpeningReport] = useState<boolean>(false);
  const [isCleaningReports, setIsCleaningReports] = useState<boolean>(false);
  const [isSavingSettings, setIsSavingSettings] = useState<boolean>(false);

  const plansRef = useRef<TestPlan[]>([]);
  const selectedPlanIdRef = useRef<string | null>(null);
  const runStatusRef = useRef<UiRunStatus>('idle');
  const activeRunIdRef = useRef<string | null>(null);
  const finishedRunIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    plansRef.current = plans;
  }, [plans]);

  useEffect(() => {
    selectedPlanIdRef.current = selectedPlanId;
  }, [selectedPlanId]);

  useEffect(() => {
    runStatusRef.current = runStatus;
  }, [runStatus]);

  useEffect(() => {
    activeRunIdRef.current = activeRunId;
  }, [activeRunId]);

  const selectedPlan = useMemo<TestPlan | null>(() => {
    if (!selectedPlanId) {
      return plans[0] ?? null;
    }
    return plans.find((plan) => plan.id === selectedPlanId) ?? plans[0] ?? null;
  }, [plans, selectedPlanId]);

  const selectedTestResult = useMemo<TestCaseResult | undefined>(() => {
    if (!selectedTestId) {
      return testResults[0];
    }
    return testResults.find((item) => item.testId === selectedTestId) ?? testResults[0];
  }, [testResults, selectedTestId]);

  const refreshPlans = useCallback(
    async (preferredPlanId?: string, signal?: AbortSignal): Promise<TestPlan[]> => {
      const payload = await fetchPlans(signal);
      if (signal?.aborted) {
        return payload.plans;
      }

      plansRef.current = payload.plans;
      setPlans(payload.plans);
      setMcpUrl(payload.mcpUrl);
      setSessionModeState(payload.sessionMode);

      const currentPlanId = preferredPlanId ?? selectedPlanIdRef.current;
      const targetPlan =
        (currentPlanId ? payload.plans.find((plan) => plan.id === currentPlanId) : undefined) ??
        payload.plans[0] ??
        null;

      const planChanged = targetPlan?.id !== selectedPlanIdRef.current;
      selectedPlanIdRef.current = targetPlan?.id ?? null;
      setSelectedPlanId(targetPlan?.id ?? null);

      if (targetPlan) {
        if (runStatusRef.current === 'running') {
          setTestResults((previous) => mergeResultsWithPlan(previous, targetPlan));
        } else if (planChanged) {
          setTestResults((previous) =>
            previous.length === 0
              ? createInitialResults(targetPlan)
              : mergeResultsWithPlan(previous, targetPlan),
          );
          if (!activeRunIdRef.current) {
            setSelectedTestId(targetPlan.tests[0]?.id ?? null);
            setSelectedStepIndex(0);
          }
        } else {
          setTestResults((previous) =>
            previous.length === 0
              ? createInitialResults(targetPlan)
              : mergeResultsWithPlan(previous, targetPlan),
          );
        }
      } else {
        setTestResults([]);
        setSelectedTestId(null);
        setSelectedStepIndex(0);
      }

      return payload.plans;
    },
    [],
  );

  const applyRunnerEvent = useCallback(
    (event: RunnerEvent): void => {
      if (event.type !== 'run:started') {
        if (finishedRunIdsRef.current.has(event.runId)) {
          return;
        }
        if (activeRunIdRef.current !== null && activeRunIdRef.current !== event.runId) {
          return;
        }
      }

      switch (event.type) {
        case 'run:started': {
          finishedRunIdsRef.current.delete(event.runId);
          activeRunIdRef.current = event.runId;
          runStatusRef.current = 'running';
          setRunStatus('running');
          setActiveRunId(event.runId);
          setErrorMessage(null);
          setReportsMessage(null);
          setIsStopping(false);

          const knownPlan = plansRef.current.find((plan) => plan.id === event.planId);
          if (knownPlan) {
            selectedPlanIdRef.current = knownPlan.id;
            setSelectedPlanId(knownPlan.id);
            setTestResults(createInitialResults(knownPlan));
            setSelectedTestId(knownPlan.tests[0]?.id ?? null);
            setSelectedStepIndex(0);
          } else {
            selectedPlanIdRef.current = event.planId;
            setSelectedPlanId(event.planId);
            setSelectedStepIndex(0);
            void refreshPlans(event.planId).catch(() => undefined);
          }
          break;
        }
        case 'test:started': {
          setTestResults((previous) => {
            const exists = previous.some((item) => item.testId === event.testId);
            if (!exists) {
              return [
                ...previous,
                {
                  testId: event.testId,
                  name: event.name,
                  status: 'running',
                  durationMs: 0,
                  steps: [],
                },
              ];
            }
            return previous.map((item) =>
              item.testId === event.testId ? { ...item, status: 'running' } : item,
            );
          });
          setSelectedTestId((current) => current ?? event.testId);
          break;
        }
        case 'step:finished': {
          setTestResults((previous) =>
            previous.map((item) => {
              if (item.testId !== event.testId) {
                return item;
              }
              const existingIndex = item.steps.findIndex((s) => s.stepId === event.step.stepId);
              const nextSteps =
                existingIndex >= 0
                  ? item.steps.map((s, idx) => (idx === existingIndex ? event.step : s))
                  : [...item.steps, event.step];
              return { ...item, steps: nextSteps };
            }),
          );
          break;
        }
        case 'test:finished': {
          setTestResults((previous) => {
            const exists = previous.some((item) => item.testId === event.result.testId);
            if (!exists) {
              return [...previous, event.result];
            }
            return previous.map((item) =>
              item.testId === event.result.testId ? event.result : item,
            );
          });
          break;
        }
        case 'run:finished': {
          finishedRunIdsRef.current.add(event.runId);
          runStatusRef.current = event.result.status;
          setRunStatus(event.result.status);
          setActiveRunId(event.runId);
          setLatestReportRunId(event.runId);
          setTestResults(event.result.tests);
          setIsStopping(false);

          const firstFailed = event.result.tests.find((item) => item.status === 'failed');
          const nextSelected = firstFailed ?? event.result.tests[0];
          if (nextSelected) {
            setSelectedTestId(nextSelected.testId);
            setSelectedStepIndex(getPreferredStepIndex(nextSelected));
          }
          break;
        }
        case 'run:error': {
          runStatusRef.current = 'failed';
          setRunStatus('failed');
          setErrorMessage(event.message);
          setIsStopping(false);
          break;
        }
      }
    },
    [refreshPlans],
  );

  const handleServerEvent = useCallback(
    (event: ServerEvent): void => {
      if (event.type === 'plans:updated') {
        void refreshPlans().catch(() => undefined);
        return;
      }
      applyRunnerEvent(event);
    },
    [applyRunnerEvent, refreshPlans],
  );

  useEffect(() => {
    const controller = new AbortController();

    const loadInitial = async (): Promise<void> => {
      try {
        const [plansPayload, settingsPayload] = await Promise.all([
          fetchPlans(controller.signal),
          fetchSettings(controller.signal).catch(() => null),
        ]);
        if (controller.signal.aborted) {
          return;
        }
        plansRef.current = plansPayload.plans;
        setPlans(plansPayload.plans);
        setMcpUrl(plansPayload.mcpUrl);
        setSessionModeState(plansPayload.sessionMode);

        if (activeRunIdRef.current === null && runStatusRef.current !== 'running') {
          const initialPlan = plansPayload.plans[0] ?? null;
          selectedPlanIdRef.current = initialPlan?.id ?? null;
          setSelectedPlanId(initialPlan?.id ?? null);
          setTestResults(createInitialResults(initialPlan));
          setSelectedTestId(initialPlan?.tests[0]?.id ?? null);
          setSelectedStepIndex(0);
        }

        if (settingsPayload) {
          setSettings(settingsPayload);
          if (activeRunIdRef.current === null) {
            setLatestReportRunId(settingsPayload.latestReportRunId);
          }
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setErrorMessage(
            error instanceof Error ? error.message : 'Error inesperado al cargar los planes.',
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    };

    const connectEventStream = async (): Promise<void> => {
      let attempt = 0;
      while (!controller.signal.aborted) {
        if (attempt > 0 && runStatusRef.current === 'running' && activeRunIdRef.current) {
          try {
            const snapshot = await fetchRunResult(activeRunIdRef.current, controller.signal);
            if (snapshot.status !== 'running' && !controller.signal.aborted) {
              applyRunnerEvent({
                type: 'run:finished',
                runId: snapshot.runId,
                result: snapshot,
              });
            }
          } catch {
            // Continuar con el reintento SSE.
          }
        }

        try {
          await subscribeServerEvents(handleServerEvent, controller.signal);
        } catch {
          // Reconexión con backoff abajo si no fue abortado.
        }

        if (controller.signal.aborted) {
          break;
        }

        const delay =
          RECONNECT_BACKOFF_MS[Math.min(attempt, RECONNECT_BACKOFF_MS.length - 1)] ?? 5000;
        attempt += 1;
        await sleepWithAbort(delay, controller.signal);
      }
    };

    void loadInitial();
    void connectEventStream();

    return () => {
      controller.abort();
    };
  }, [applyRunnerEvent, handleServerEvent]);

  const selectPlan = useCallback(
    (planId: string): void => {
      const target = plans.find((plan) => plan.id === planId) ?? null;
      if (!target) {
        return;
      }
      selectedPlanIdRef.current = target.id;
      setSelectedPlanId(target.id);
      runStatusRef.current = 'idle';
      setRunStatus('idle');
      activeRunIdRef.current = null;
      setActiveRunId(null);
      setTestResults(createInitialResults(target));
      setSelectedTestId(target.tests[0]?.id ?? null);
      setSelectedStepIndex(0);
      setErrorMessage(null);
    },
    [plans],
  );

  const selectTest = useCallback(
    (testId: string): void => {
      setSelectedTestId(testId);
      const target = testResults.find((item) => item.testId === testId);
      setSelectedStepIndex(getPreferredStepIndex(target));
    },
    [testResults],
  );

  const selectStep = useCallback(
    (stepIndex: number): void => {
      const maxIndex = Math.max(0, (selectedTestResult?.steps.length ?? 1) - 1);
      const clamped = Math.min(Math.max(0, stepIndex), maxIndex);
      setSelectedStepIndex(clamped);
    },
    [selectedTestResult],
  );

  const startRun = useCallback(
    async (testIds?: string[]): Promise<void> => {
      if (!selectedPlan || runStatus === 'running') {
        return;
      }

      setErrorMessage(null);
      setReportsMessage(null);
      setIsStopping(false);
      runStatusRef.current = 'running';
      setRunStatus('running');
      activeRunIdRef.current = null;
      setActiveRunId(null);

      setTestResults(createInitialResults(selectedPlan));

      if (testIds && testIds[0]) {
        setSelectedTestId(testIds[0]);
      } else if (selectedPlan.tests[0]) {
        setSelectedTestId(selectedPlan.tests[0].id);
      }
      setSelectedStepIndex(0);

      try {
        const started = await requestStartRun({
          planId: selectedPlan.id,
          testIds,
          sessionMode,
        });
        if (!finishedRunIdsRef.current.has(started.runId)) {
          activeRunIdRef.current = started.runId;
          setActiveRunId(started.runId);
        }
      } catch (error) {
        runStatusRef.current = 'failed';
        setRunStatus('failed');
        setErrorMessage(
          error instanceof Error ? error.message : 'No se pudo completar la ejecución.',
        );
        setIsStopping(false);
      }
    },
    [runStatus, selectedPlan, sessionMode],
  );

  const stopRun = useCallback(async (): Promise<void> => {
    if (!activeRunId || runStatus !== 'running') {
      return;
    }

    setIsStopping(true);
    setErrorMessage(null);

    try {
      await requestStopRun(activeRunId);
    } catch (error) {
      setIsStopping(false);
      setErrorMessage(error instanceof Error ? error.message : 'No se pudo detener la ejecución.');
    }
  }, [activeRunId, runStatus]);

  const rewindStep = useCallback((): void => {
    setSelectedStepIndex(0);
  }, []);

  const previousStep = useCallback((): void => {
    setSelectedStepIndex((current) => Math.max(0, current - 1));
  }, []);

  const nextStep = useCallback((): void => {
    const stepCount = selectedTestResult?.steps.length ?? 0;
    if (stepCount === 0) {
      return;
    }
    setSelectedStepIndex((current) => Math.min(stepCount - 1, current + 1));
  }, [selectedTestResult]);

  const setSessionMode = useCallback((mode: SessionMode): void => {
    setSessionModeState(mode);
    setSessionMessage(null);
  }, []);

  const openSession = useCallback(async (): Promise<void> => {
    setIsOpeningSession(true);
    setSessionMessage(null);
    setReportsMessage(null);
    setErrorMessage(null);

    try {
      await openPersistentSession();
      setSessionModeState('persistent');
      setSessionMessage(
        'Sesión persistente lista para iniciar sesión en páginas privadas o en borrador.',
      );
      setNoticeTone('success');
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'No se pudo abrir la sesión persistente.',
      );
    } finally {
      setIsOpeningSession(false);
    }
  }, []);

  const openLatestReport = useCallback(async (): Promise<void> => {
    setIsOpeningReport(true);
    setErrorMessage(null);
    setSessionMessage(null);
    setReportsMessage(null);

    try {
      await requestOpenReport(latestReportRunId ?? undefined);
      setReportsMessage('Informe abierto en el navegador predeterminado.');
      setNoticeTone('success');
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'No se pudo abrir el informe.');
    } finally {
      setIsOpeningReport(false);
    }
  }, [latestReportRunId]);

  const openReportsFolder = useCallback(async (): Promise<void> => {
    setErrorMessage(null);
    setSessionMessage(null);
    setReportsMessage(null);

    try {
      await requestOpenReportsFolder();
      setReportsMessage('Carpeta de informes abierta.');
      setNoticeTone('success');
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'No se pudo abrir la carpeta de informes.',
      );
    }
  }, []);

  const cleanupReports = useCallback(async (): Promise<void> => {
    setIsCleaningReports(true);
    setErrorMessage(null);
    setSessionMessage(null);
    setReportsMessage(null);

    try {
      const result = await requestCleanupReports();
      setLatestReportRunId(result.latestReportRunId);
      setReportsMessage(
        result.deletedCount === 0
          ? 'No había informes antiguos que limpiar.'
          : result.deletedCount === 1
            ? 'Se eliminó 1 informe antiguo.'
            : `Se eliminaron ${result.deletedCount} informes antiguos.`,
      );
      setNoticeTone('success');
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'No se pudo limpiar el historial.');
    } finally {
      setIsCleaningReports(false);
    }
  }, []);

  const showNotice = useCallback((message: string, tone: NoticeTone = 'success'): void => {
    setSessionMessage(null);
    setNoticeTone(tone);
    setReportsMessage(message);
  }, []);

  const dismissNotices = useCallback((): void => {
    setSessionMessage(null);
    setReportsMessage(null);
    setNoticeTone('success');
  }, []);

  const saveSettings = useCallback(
    async (
      request: UpdateSettingsRequest,
    ): Promise<{ ok: true } | { ok: false; message: string }> => {
      setIsSavingSettings(true);
      setErrorMessage(null);
      setSessionMessage(null);
      setReportsMessage(null);

      try {
        const updated = await requestUpdateSettings(request);
        setSettings(updated);
        setLatestReportRunId(updated.latestReportRunId);
        setReportsMessage('Ajustes guardados.');
        setNoticeTone('success');
        return { ok: true };
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'No se pudo guardar la configuración.';
        return { ok: false, message };
      } finally {
        setIsSavingSettings(false);
      }
    },
    [],
  );

  const durationMs = useMemo(() => calculateTotalDuration(testResults), [testResults]);
  const totalSteps = selectedTestResult?.steps.length ?? 0;

  const value = useMemo<RunnerContextValue>(
    () => ({
      state: {
        plans,
        selectedPlanId: selectedPlan?.id ?? null,
        selectedPlan,
        mcpUrl,
        sessionMode,
        sessionMessage,
        settings,
        latestReportRunId,
        reportsMessage,
        noticeTone,
        runStatus,
        activeRunId,
        testResults,
        selectedTestId,
        selectedStepIndex,
        durationMs,
        errorMessage,
      },
      actions: {
        selectPlan,
        selectTest,
        selectStep,
        startRun,
        stopRun,
        rewindStep,
        previousStep,
        nextStep,
        setSessionMode,
        openSession,
        openLatestReport,
        openReportsFolder,
        cleanupReports,
        showNotice,
        dismissNotices,
        saveSettings,
      },
      meta: {
        isLoading,
        isRunning: runStatus === 'running',
        isStopping,
        isOpeningSession,
        isOpeningReport,
        isCleaningReports,
        isSavingSettings,
        canRewind: totalSteps > 0 && selectedStepIndex > 0,
        canPreviousStep: totalSteps > 0 && selectedStepIndex > 0,
        canNextStep: totalSteps > 0 && selectedStepIndex < totalSteps - 1,
      },
    }),
    [
      plans,
      selectedPlan,
      mcpUrl,
      sessionMode,
      sessionMessage,
      settings,
      latestReportRunId,
      reportsMessage,
      noticeTone,
      runStatus,
      activeRunId,
      testResults,
      selectedTestId,
      selectedStepIndex,
      durationMs,
      errorMessage,
      selectPlan,
      selectTest,
      selectStep,
      startRun,
      stopRun,
      rewindStep,
      previousStep,
      nextStep,
      setSessionMode,
      openSession,
      openLatestReport,
      openReportsFolder,
      cleanupReports,
      showNotice,
      dismissNotices,
      saveSettings,
      isLoading,
      isStopping,
      isOpeningSession,
      isOpeningReport,
      isCleaningReports,
      isSavingSettings,
      totalSteps,
    ],
  );

  return <RunnerContext.Provider value={value}>{children}</RunnerContext.Provider>;
};
