import type { StepArtifact, TestCaseResult, TestRunResult } from './run.js';

export interface RunStartedEvent {
  type: 'run:started';
  runId: string;
  planId: string;
  planName: string;
  startedAt: string;
  totalTests: number;
}

export interface TestStartedEvent {
  type: 'test:started';
  runId: string;
  testId: string;
  name: string;
  startedAt: string;
}

export interface StepFinishedEvent {
  type: 'step:finished';
  runId: string;
  testId: string;
  step: StepArtifact;
}

export interface TestFinishedEvent {
  type: 'test:finished';
  runId: string;
  result: TestCaseResult;
}

export interface RunFinishedEvent {
  type: 'run:finished';
  runId: string;
  result: TestRunResult;
}

export interface RunErrorEvent {
  type: 'run:error';
  runId: string;
  message: string;
  occurredAt: string;
}

export type RunnerEvent =
  | RunStartedEvent
  | TestStartedEvent
  | StepFinishedEvent
  | TestFinishedEvent
  | RunFinishedEvent
  | RunErrorEvent;

export interface PlansUpdatedEvent {
  type: 'plans:updated';
  updatedAt: string;
}

export type ServerEvent = RunnerEvent | PlansUpdatedEvent;
