import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import type { RunnerEvent, TestCaseResult, TestPlan } from '@allyme/contracts';
import {
  fetchPlans,
  openPersistentSession,
  startRun as requestStartRun,
  stopRun as requestStopRun,
  subscribeRunEvents,
} from '@/api/runnerClient.js';
import type { SessionMode } from '@/api/runnerClient.js';
import { RunnerContext } from '@/context/RunnerContext/context.js';
import type { RunnerContextValue, UiRunStatus } from '@/context/RunnerContext/context.js';

interface RunnerProviderProps {
  children: ReactNode;
}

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

export const RunnerProvider = ({ children }: RunnerProviderProps): ReactElement => {
  const [plans, setPlans] = useState<TestPlan[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [mcpUrl, setMcpUrl] = useState<string>('');
  const [sessionMode, setSessionModeState] = useState<SessionMode>('ephemeral');
  const [sessionMessage, setSessionMessage] = useState<string | null>(null);
  const [runStatus, setRunStatus] = useState<UiRunStatus>('idle');
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<TestCaseResult[]>([]);
  const [selectedTestId, setSelectedTestId] = useState<string | null>(null);
  const [selectedStepIndex, setSelectedStepIndex] = useState<number>(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isStopping, setIsStopping] = useState<boolean>(false);
  const [isOpeningSession, setIsOpeningSession] = useState<boolean>(false);

  const eventStreamAbortRef = useRef<AbortController | null>(null);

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

  const applyEvent = useCallback((event: RunnerEvent): void => {
    switch (event.type) {
      case 'run:started': {
        setRunStatus('running');
        setActiveRunId(event.runId);
        setErrorMessage(null);
        break;
      }
      case 'test:started': {
        setTestResults((previous) =>
          previous.map((item) =>
            item.testId === event.testId ? { ...item, status: 'running' } : item,
          ),
        );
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
        setTestResults((previous) =>
          previous.map((item) => (item.testId === event.result.testId ? event.result : item)),
        );
        break;
      }
      case 'run:finished': {
        setRunStatus(event.result.status);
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
        setRunStatus('failed');
        setErrorMessage(event.message);
        setIsStopping(false);
        break;
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    const load = async (): Promise<void> => {
      try {
        const payload = await fetchPlans(controller.signal);
        setPlans(payload.plans);
        setMcpUrl(payload.mcpUrl);
        setSessionModeState(payload.sessionMode);

        const initialPlan = payload.plans[0] ?? null;
        setSelectedPlanId(initialPlan?.id ?? null);
        setTestResults(createInitialResults(initialPlan));
        setSelectedTestId(initialPlan?.tests[0]?.id ?? null);
        setSelectedStepIndex(0);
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

    void load();

    return () => {
      controller.abort();
      eventStreamAbortRef.current?.abort();
    };
  }, []);

  const selectPlan = useCallback(
    (planId: string): void => {
      const target = plans.find((plan) => plan.id === planId) ?? null;
      if (!target) {
        return;
      }
      setSelectedPlanId(target.id);
      setRunStatus('idle');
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

      eventStreamAbortRef.current?.abort();
      const abortController = new AbortController();
      eventStreamAbortRef.current = abortController;

      setErrorMessage(null);
      setIsStopping(false);
      setRunStatus('running');

      setTestResults(
        selectedPlan.tests.map((testCase) => ({
          testId: testCase.id,
          name: testCase.name,
          status: 'pending',
          durationMs: 0,
          steps: [],
        })),
      );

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
        setActiveRunId(started.runId);

        await subscribeRunEvents(started.runId, applyEvent, abortController.signal);
      } catch (error) {
        if (!abortController.signal.aborted) {
          setRunStatus('failed');
          setErrorMessage(
            error instanceof Error ? error.message : 'No se pudo completar la ejecución.',
          );
          setIsStopping(false);
        }
      }
    },
    [applyEvent, runStatus, selectedPlan, sessionMode],
  );

  const stopRun = useCallback(async (): Promise<void> => {
    if (!activeRunId || runStatus !== 'running') {
      return;
    }

    setIsStopping(true);
    setErrorMessage(null);

    try {
      await requestStopRun(activeRunId);
      eventStreamAbortRef.current?.abort();
      setRunStatus('stopped');
      setTestResults((previous) =>
        previous.map((item) => (item.status === 'running' ? { ...item, status: 'stopped' } : item)),
      );
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'No se pudo detener la ejecución.');
    } finally {
      setIsStopping(false);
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
    setErrorMessage(null);

    try {
      await openPersistentSession();
      setSessionModeState('persistent');
      setSessionMessage(
        'Sesión persistente lista para iniciar sesión en páginas privadas o en borrador.',
      );
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'No se pudo abrir la sesión persistente.',
      );
    } finally {
      setIsOpeningSession(false);
    }
  }, []);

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
      },
      meta: {
        isLoading,
        isRunning: runStatus === 'running',
        isStopping,
        isOpeningSession,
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
      isLoading,
      isStopping,
      isOpeningSession,
      totalSteps,
    ],
  );

  return <RunnerContext.Provider value={value}>{children}</RunnerContext.Provider>;
};
