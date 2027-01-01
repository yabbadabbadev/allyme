import type { AllymeLocale } from './plan.js';

export type A11yImpact = 'minor' | 'moderate' | 'serious' | 'critical';

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface A11yViolation {
  id: string;
  impact: A11yImpact;
  description: string;
  help: string;
  helpUrl: string;
  wcagTags: string[];
  selector: string;
  boundingBox?: BoundingBox;
}

export type StepStatus = 'passed' | 'failed' | 'skipped';

export interface StepArtifact {
  stepId: string;
  label: string;
  status: StepStatus;
  durationMs: number;
  beforeScreenshotPath?: string;
  afterScreenshotPath?: string;
  errorMessage?: string;
  violations: A11yViolation[];
}

export type TestCaseStatus = 'pending' | 'running' | 'passed' | 'failed' | 'stopped';

export interface TestCaseResult {
  testId: string;
  name: string;
  status: TestCaseStatus;
  durationMs: number;
  steps: StepArtifact[];
  videoPath?: string;
}

export type TestRunStatus = 'running' | 'passed' | 'failed' | 'stopped';

export interface TestRunResult {
  runId: string;
  planId: string;
  planName: string;
  startedAt: string;
  finishedAt?: string;
  status: TestRunStatus;
  outputDir: string;
  tests: TestCaseResult[];
}

export interface SessionConfig {
  mode: 'ephemeral' | 'persistent';
  profileDir?: string;
  locale: AllymeLocale;
}
