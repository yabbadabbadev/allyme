export type AllymeLocale = 'es' | 'en';

export type WaitForState = 'attached' | 'detached' | 'visible' | 'hidden';

export interface BaseTestStep {
  id: string;
  label: string;
  captureScreenshots?: boolean;
}

export interface NavigateStep extends BaseTestStep {
  type: 'navigate';
  url: string;
}

export interface ClickStep extends BaseTestStep {
  type: 'click';
  selector: string;
}

export interface FillStep extends BaseTestStep {
  type: 'fill';
  selector: string;
  value: string;
}

export interface PressStep extends BaseTestStep {
  type: 'press';
  key: string;
  selector?: string;
}

export interface WaitForStep extends BaseTestStep {
  type: 'waitFor';
  selector?: string;
  timeoutMs?: number;
  state?: WaitForState;
}

export interface AxeCheckStep extends BaseTestStep {
  type: 'axeCheck';
  selector?: string;
  tags?: string[];
}

export type TestStep = NavigateStep | ClickStep | FillStep | PressStep | WaitForStep | AxeCheckStep;

export interface TestCase {
  id: string;
  name: string;
  description?: string;
  steps: TestStep[];
}

export interface TestPlan {
  schemaVersion: 1;
  id: string;
  name: string;
  baseUrl: string;
  locale?: AllymeLocale;
  tests: TestCase[];
}
