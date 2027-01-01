export type {
  AllymeLocale,
  AxeCheckStep,
  BaseTestStep,
  ClickStep,
  FillStep,
  NavigateStep,
  PressStep,
  TestCase,
  TestPlan,
  TestStep,
  WaitForState,
  WaitForStep,
} from './plan.js';

export type {
  A11yImpact,
  A11yViolation,
  BoundingBox,
  SessionConfig,
  StepArtifact,
  StepStatus,
  TestCaseResult,
  TestCaseStatus,
  TestRunResult,
  TestRunStatus,
} from './run.js';

export type {
  RunErrorEvent,
  RunFinishedEvent,
  RunnerEvent,
  RunStartedEvent,
  StepFinishedEvent,
  TestFinishedEvent,
  TestStartedEvent,
} from './events.js';

export { validateTestPlan } from './validation.js';
export type { TestPlanValidationResult } from './validation.js';
