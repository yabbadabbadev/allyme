import { createContext, useContext } from 'react';
import type { TestCaseResult, TestPlan, TestRunStatus } from '@allyme/contracts';
import type { AppSettingsPayload, SessionMode, UpdateSettingsRequest } from '@/api/runnerClient.ts';

export type UiRunStatus = 'idle' | TestRunStatus;
export type NoticeTone = 'success' | 'error';

export interface RunnerState {
  plans: TestPlan[];
  selectedPlanId: string | null;
  selectedPlan: TestPlan | null;
  mcpUrl: string;
  sessionMode: SessionMode;
  sessionMessage: string | null;
  settings: AppSettingsPayload | null;
  latestReportRunId: string | null;
  reportsMessage: string | null;
  noticeTone: NoticeTone;
  runStatus: UiRunStatus;
  activeRunId: string | null;
  testResults: TestCaseResult[];
  selectedTestId: string | null;
  selectedStepIndex: number;
  durationMs: number;
  errorMessage: string | null;
}

export interface RunnerActions {
  selectPlan: (planId: string) => void;
  selectTest: (testId: string) => void;
  selectStep: (stepIndex: number) => void;
  startRun: (testIds?: string[]) => Promise<void>;
  stopRun: () => Promise<void>;
  rewindStep: () => void;
  previousStep: () => void;
  nextStep: () => void;
  setSessionMode: (mode: SessionMode) => void;
  openSession: () => Promise<void>;
  openLatestReport: () => Promise<void>;
  openReportsFolder: () => Promise<void>;
  cleanupReports: () => Promise<void>;
  showNotice: (message: string, tone?: NoticeTone) => void;
  dismissNotices: () => void;
  saveSettings: (
    request: UpdateSettingsRequest,
  ) => Promise<{ ok: true } | { ok: false; message: string }>;
}

export interface RunnerMeta {
  isLoading: boolean;
  isRunning: boolean;
  isStopping: boolean;
  isOpeningSession: boolean;
  isOpeningReport: boolean;
  isCleaningReports: boolean;
  isSavingSettings: boolean;
  canRewind: boolean;
  canPreviousStep: boolean;
  canNextStep: boolean;
}

export interface RunnerContextValue {
  state: RunnerState;
  actions: RunnerActions;
  meta: RunnerMeta;
}

export const RunnerContext = createContext<RunnerContextValue | null>(null);

export function useRunner(): RunnerContextValue {
  const context = useContext(RunnerContext);
  if (!context) {
    throw new Error('useRunner debe utilizarse dentro de un RunnerProvider.');
  }
  return context;
}
