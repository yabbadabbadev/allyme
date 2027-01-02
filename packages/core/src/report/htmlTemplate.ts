import type {
  A11yImpact,
  A11yViolation,
  StepStatus,
  TestCaseStatus,
  TestRunStatus,
} from '@allyme/contracts';

export interface ReportStepView {
  stepId: string;
  label: string;
  status: StepStatus;
  durationMs: number;
  beforeAssetId?: string;
  afterAssetId?: string;
  errorMessage?: string;
  violations: A11yViolation[];
}

export interface ReportVideoView {
  fileName: string;
  sizeBytes?: number;
  oversized: boolean;
  missing: boolean;
}

export interface ReportTestView {
  testId: string;
  name: string;
  status: TestCaseStatus;
  durationMs: number;
  video?: ReportVideoView;
  steps: ReportStepView[];
}

export interface ReportSummary {
  totalTests: number;
  passedTests: number;
  failedTests: number;
  stoppedTests: number;
  pendingTests: number;
  runningTests: number;
  totalViolations: number;
  totalDurationMs: number;
}

export interface ReportViewModel {
  runId: string;
  planId: string;
  planName: string;
  baseUrl?: string;
  startedAt: string;
  finishedAt?: string;
  status: TestRunStatus;
  imageFormatLabel: string;
  summary: ReportSummary;
  warnings: string[];
  assets: Record<string, string>;
  tests: ReportTestView[];
}

export function formatRunStatusEs(status: TestRunStatus): string {
  switch (status) {
    case 'passed':
      return 'Pasado';
    case 'failed':
      return 'Fallido';
    case 'stopped':
      return 'Detenido';
    case 'running':
      return 'En ejecución';
  }
}

export function formatTestStatusEs(status: TestCaseStatus): string {
  switch (status) {
    case 'passed':
      return 'Pasado';
    case 'failed':
      return 'Fallido';
    case 'stopped':
      return 'Detenido';
    case 'running':
      return 'En ejecución';
    case 'pending':
      return 'Pendiente';
  }
}

export function formatStepStatusEs(status: StepStatus): string {
  switch (status) {
    case 'passed':
      return 'Pasado';
    case 'failed':
      return 'Fallido';
    case 'skipped':
      return 'Omitido';
  }
}

export function formatImpactEs(impact: A11yImpact): string {
  switch (impact) {
    case 'critical':
      return 'Crítico';
    case 'serious':
      return 'Grave';
    case 'moderate':
      return 'Moderado';
    case 'minor':
      return 'Menor';
  }
}

export function formatDurationMs(durationMs: number): string {
  if (durationMs < 1000) {
    return `${Math.round(durationMs)} ms`;
  }
  return `${(durationMs / 1000).toFixed(2)} s`;
}

export function formatMiB(bytes: number): string {
  const mib = bytes / (1024 * 1024);
  return Number.isInteger(mib) ? `${mib} MiB` : `${mib.toFixed(2)} MiB`;
}

export function formatWcagTag(tag: string): string {
  const criterionMatch = /^wcag(\d)(\d)(\d+)$/i.exec(tag);
  if (criterionMatch !== null) {
    const [, major, minor, patch] = criterionMatch;
    if (major !== undefined && minor !== undefined && patch !== undefined) {
      return `WCAG ${major}.${minor}.${patch}`;
    }
  }

  const levelMatch = /^wcag(\d)(\d?)(a{1,3})$/i.exec(tag);
  if (levelMatch !== null) {
    const [, major, minor, level] = levelMatch;
    if (major !== undefined && level !== undefined) {
      const version = minor && minor.length > 0 ? `${major}.${minor}` : `${major}.0`;
      return `WCAG ${version} ${level.toUpperCase()}`;
    }
  }

  return tag;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function serializeJsonForScript(data: unknown): string {
  return JSON.stringify(data)
    .replaceAll('<', '\\u003c')
    .replaceAll('\u2028', '\\u2028')
    .replaceAll('\u2029', '\\u2029');
}

export function sanitizeHttpUrl(rawUrl: string): string | undefined {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

const REPORT_STYLES = `
/* Direction: optical proof-sheet / mineral stone-graphite + deep petrol-teal accent. */
:root {
  color-scheme: light dark;
  --font-sans: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", system-ui, Roboto, sans-serif;
  --font-mono: ui-monospace, "SF Mono", SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;

  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 20px;
  --space-6: 24px;
  --space-8: 32px;

  --radius-xs: 4px;
  --radius-sm: 6px;
  --radius-md: 8px;
  --radius-lg: 12px;

  --ease-out: cubic-bezier(0.22, 1, 0.36, 1);
  --duration-fast: 150ms;

  /* Light ramp (stone-graphite) */
  --bg-light: #f5f5f3;
  --surface-light: #ffffff;
  --surface-muted-light: #efefec;
  --surface-hover-light: #e7e7e3;
  --border-light: rgba(23, 24, 26, 0.09);
  --border-strong-light: rgba(23, 24, 26, 0.16);
  --text-light: #17181a;
  --text-secondary-light: #43464b;
  --text-muted-light: #5c6066;
  --on-accent-light: #ffffff;
  --accent-light: #0f6b6e;
  --accent-hover-light: #0c5659;
  --pass-light: #0f5132;
  --pass-bg-light: #edf7f1;
  --pass-border-light: #b4dcc4;
  --fail-light: #8a1c14;
  --fail-bg-light: #fdf2f1;
  --fail-border-light: #ecc1bd;
  --serious-light: #9a3b12;
  --serious-bg-light: #fdf3ec;
  --serious-border-light: #e9c9b2;
  --warn-light: #8a4f00;
  --warn-bg-light: #fdf6ea;
  --warn-border-light: #e6d0a2;
  --info-light: #0f5659;
  --info-bg-light: #ecf5f5;
  --info-border-light: #b4d6d7;
  --shadow-sm-light: 0 1px 2px rgba(23, 24, 26, 0.05);
  --shadow-handle-light: 0 4px 12px rgba(23, 24, 26, 0.16);

  /* Dark ramp (graphite) */
  --bg-dark: #141517;
  --surface-dark: #1b1c1f;
  --surface-muted-dark: #24262a;
  --surface-hover-dark: #2c2f34;
  --border-dark: rgba(236, 236, 239, 0.1);
  --border-strong-dark: rgba(236, 236, 239, 0.18);
  --text-dark: #ececef;
  --text-secondary-dark: #c5c8ce;
  --text-muted-dark: #9498a0;
  --on-accent-dark: #0b1f20;
  --accent-dark: #5ec2c6;
  --accent-hover-dark: #78ced2;
  --pass-dark: #6ad39e;
  --pass-bg-dark: #12261d;
  --pass-border-dark: #244f3b;
  --fail-dark: #f28b82;
  --fail-bg-dark: #2e1818;
  --fail-border-dark: #5e2c2a;
  --serious-dark: #f4a472;
  --serious-bg-dark: #2b1d14;
  --serious-border-dark: #5c3a25;
  --warn-dark: #eac36b;
  --warn-bg-dark: #292212;
  --warn-border-dark: #574722;
  --info-dark: #74cfd2;
  --info-bg-dark: #142627;
  --info-border-dark: #274c4e;
  --shadow-sm-dark: 0 1px 2px rgba(0, 0, 0, 0.24);
  --shadow-handle-dark: 0 4px 12px rgba(0, 0, 0, 0.4);

  --bg: var(--bg-light);
  --surface: var(--surface-light);
  --surface-muted: var(--surface-muted-light);
  --surface-hover: var(--surface-hover-light);
  --border: var(--border-light);
  --border-strong: var(--border-strong-light);
  --text: var(--text-light);
  --text-secondary: var(--text-secondary-light);
  --text-muted: var(--text-muted-light);
  --on-accent: var(--on-accent-light);
  --accent: var(--accent-light);
  --accent-hover: var(--accent-hover-light);
  --pass: var(--pass-light);
  --pass-bg: var(--pass-bg-light);
  --pass-border: var(--pass-border-light);
  --fail: var(--fail-light);
  --fail-bg: var(--fail-bg-light);
  --fail-border: var(--fail-border-light);
  --serious: var(--serious-light);
  --serious-bg: var(--serious-bg-light);
  --serious-border: var(--serious-border-light);
  --warn: var(--warn-light);
  --warn-bg: var(--warn-bg-light);
  --warn-border: var(--warn-border-light);
  --info: var(--info-light);
  --info-bg: var(--info-bg-light);
  --info-border: var(--info-border-light);
  --shadow-sm: var(--shadow-sm-light);
  --shadow-handle: var(--shadow-handle-light);
}

@media (prefers-color-scheme: dark) {
  :root {
    --bg: var(--bg-dark);
    --surface: var(--surface-dark);
    --surface-muted: var(--surface-muted-dark);
    --surface-hover: var(--surface-hover-dark);
    --border: var(--border-dark);
    --border-strong: var(--border-strong-dark);
    --text: var(--text-dark);
    --text-secondary: var(--text-secondary-dark);
    --text-muted: var(--text-muted-dark);
    --on-accent: var(--on-accent-dark);
    --accent: var(--accent-dark);
    --accent-hover: var(--accent-hover-dark);
    --pass: var(--pass-dark);
    --pass-bg: var(--pass-bg-dark);
    --pass-border: var(--pass-border-dark);
    --fail: var(--fail-dark);
    --fail-bg: var(--fail-bg-dark);
    --fail-border: var(--fail-border-dark);
    --serious: var(--serious-dark);
    --serious-bg: var(--serious-bg-dark);
    --serious-border: var(--serious-border-dark);
    --warn: var(--warn-dark);
    --warn-bg: var(--warn-bg-dark);
    --warn-border: var(--warn-border-dark);
    --info: var(--info-dark);
    --info-bg: var(--info-bg-dark);
    --info-border: var(--info-border-dark);
    --shadow-sm: var(--shadow-sm-dark);
    --shadow-handle: var(--shadow-handle-dark);
  }
}

@supports (color: light-dark(white, black)) {
  :root {
    --bg: light-dark(var(--bg-light), var(--bg-dark));
    --surface: light-dark(var(--surface-light), var(--surface-dark));
    --surface-muted: light-dark(var(--surface-muted-light), var(--surface-muted-dark));
    --surface-hover: light-dark(var(--surface-hover-light), var(--surface-hover-dark));
    --border: light-dark(var(--border-light), var(--border-dark));
    --border-strong: light-dark(var(--border-strong-light), var(--border-strong-dark));
    --text: light-dark(var(--text-light), var(--text-dark));
    --text-secondary: light-dark(var(--text-secondary-light), var(--text-secondary-dark));
    --text-muted: light-dark(var(--text-muted-light), var(--text-muted-dark));
    --on-accent: light-dark(var(--on-accent-light), var(--on-accent-dark));
    --accent: light-dark(var(--accent-light), var(--accent-dark));
    --accent-hover: light-dark(var(--accent-hover-light), var(--accent-hover-dark));
    --pass: light-dark(var(--pass-light), var(--pass-dark));
    --pass-bg: light-dark(var(--pass-bg-light), var(--pass-bg-dark));
    --pass-border: light-dark(var(--pass-border-light), var(--pass-border-dark));
    --fail: light-dark(var(--fail-light), var(--fail-dark));
    --fail-bg: light-dark(var(--fail-bg-light), var(--fail-bg-dark));
    --fail-border: light-dark(var(--fail-border-light), var(--fail-border-dark));
    --serious: light-dark(var(--serious-light), var(--serious-dark));
    --serious-bg: light-dark(var(--serious-bg-light), var(--serious-bg-dark));
    --serious-border: light-dark(var(--serious-border-light), var(--serious-border-dark));
    --warn: light-dark(var(--warn-light), var(--warn-dark));
    --warn-bg: light-dark(var(--warn-bg-light), var(--warn-bg-dark));
    --warn-border: light-dark(var(--warn-border-light), var(--warn-border-dark));
    --info: light-dark(var(--info-light), var(--info-dark));
    --info-bg: light-dark(var(--info-bg-light), var(--info-bg-dark));
    --info-border: light-dark(var(--info-border-light), var(--info-border-dark));
    --shadow-sm: light-dark(var(--shadow-sm-light), var(--shadow-sm-dark));
    --shadow-handle: light-dark(var(--shadow-handle-light), var(--shadow-handle-dark));
  }
}

* {
  box-sizing: border-box;
}

body {
  margin: 0;
  font-family: var(--font-sans);
  font-size: 16px;
  line-height: 1.5;
  color: var(--text);
  background: var(--bg);
  -webkit-font-smoothing: antialiased;
}

main {
  max-width: 1120px;
  margin: 0 auto;
  padding: var(--space-6) var(--space-4) 48px;
}

.report-header {
  background: var(--surface);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-sm);
  padding: var(--space-5);
  margin-bottom: var(--space-5);
}

.report-header__top {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-3);
}

.report-header__badges {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}

.report-title {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 600;
  line-height: 1.3;
  letter-spacing: -0.01em;
}

.report-meta {
  margin: var(--space-2) 0 0;
  color: var(--text-muted);
  font-size: 0.875rem;
  font-variant-numeric: tabular-nums;
}

.report-meta code {
  font-family: var(--font-mono);
  font-size: 0.8125rem;
  color: var(--text-secondary);
}

.report-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  margin-top: var(--space-4);
}

.report-action-btn {
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  height: 32px;
  padding: 0 var(--space-3);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-md);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 0.875rem;
  font-weight: 500;
  line-height: 1;
  cursor: pointer;
  transition:
    background-color var(--duration-fast) var(--ease-out),
    border-color var(--duration-fast) var(--ease-out),
    transform var(--duration-fast) var(--ease-out);
}

.report-action-btn:hover {
  background: var(--surface-muted);
}

.report-action-btn:active {
  transform: scale(0.98);
}

.report-action-btn:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.report-action-btn--primary {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--on-accent);
}

.report-action-btn--primary:hover {
  background: var(--accent-hover);
  border-color: var(--accent-hover);
}

.report-actions__status {
  margin: 0;
  font-size: 0.875rem;
  color: var(--text-muted);
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: var(--space-3);
  margin-top: var(--space-4);
}

.summary-card {
  background: var(--surface-muted);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  padding: var(--space-3) var(--space-4);
}

.summary-card__label {
  display: block;
  font-size: 0.75rem;
  font-weight: 400;
  color: var(--text-muted);
}

.summary-card__value {
  display: block;
  margin-top: var(--space-1);
  font-family: var(--font-mono);
  font-size: 1.5rem;
  font-weight: 500;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
  color: var(--text);
}

.badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-1);
  height: 24px;
  border-radius: var(--radius-xs);
  padding: 0 var(--space-2);
  font-size: 0.75rem;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  border: 1px solid transparent;
}

.badge--mono {
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
}

.badge--passed { color: var(--pass); background: var(--pass-bg); border-color: var(--pass-border); }
.badge--failed, .badge--critical { color: var(--fail); background: var(--fail-bg); border-color: var(--fail-border); }
.badge--serious { color: var(--serious); background: var(--serious-bg); border-color: var(--serious-border); }
.badge--stopped, .badge--moderate { color: var(--warn); background: var(--warn-bg); border-color: var(--warn-border); }
.badge--running { color: var(--info); background: var(--info-bg); border-color: var(--info-border); }
.badge--minor, .badge--pending, .badge--skipped, .badge--neutral {
  color: var(--text-secondary);
  background: var(--surface-muted);
  border-color: var(--border);
}

.warnings-box {
  background: var(--warn-bg);
  border: 1px solid var(--warn-border);
  border-radius: var(--radius-md);
  padding: var(--space-4) var(--space-5);
  margin-bottom: var(--space-5);
}

.warnings-box h2 {
  margin: 0 0 var(--space-2);
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--warn);
}

.warnings-box ul {
  margin: 0;
  padding-left: var(--space-5);
  font-size: 0.875rem;
  color: var(--text-secondary);
}

.test-card {
  background: var(--surface);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-sm);
  padding: var(--space-5);
  margin-bottom: var(--space-4);
}

.test-card__header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-2);
  padding-bottom: var(--space-3);
  border-bottom: 1px solid var(--border);
}

.test-card__meta {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
}

.test-card__title {
  margin: 0;
  font-size: 1rem;
  font-weight: 600;
  line-height: 1.3;
}

.video-note {
  margin: var(--space-3) 0 0;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-md);
  background: var(--surface-muted);
  border: 1px solid var(--border);
  font-size: 0.875rem;
  color: var(--text-secondary);
}

.video-note--warn {
  background: var(--warn-bg);
  border-color: var(--warn-border);
  color: var(--warn);
}

.video-note code {
  font-family: var(--font-mono);
  font-size: 0.8125rem;
}

.step-card {
  margin-top: var(--space-4);
  padding: var(--space-4);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--bg);
}

.step-card__header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-2);
}

.step-card__meta {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
}

.step-card__title {
  margin: 0;
  font-size: 0.9375rem;
  font-weight: 600;
}

.step-error {
  margin: var(--space-3) 0 0;
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-md);
  color: var(--fail);
  background: var(--fail-bg);
  border: 1px solid var(--fail-border);
  font-size: 0.875rem;
}

.compare-block {
  margin-top: var(--space-3);
}

.compare-toolbar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-2);
  margin-bottom: var(--space-2);
}

.compare-toggle {
  display: inline-flex;
  padding: 2px;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--surface-muted);
}

.compare-toggle__btn {
  appearance: none;
  border: 0;
  height: 24px;
  padding: 0 var(--space-3);
  border-radius: var(--radius-sm);
  font: inherit;
  font-size: 0.75rem;
  font-weight: 500;
  line-height: 1;
  color: var(--text-muted);
  background: transparent;
  cursor: pointer;
  transition:
    background-color var(--duration-fast) var(--ease-out),
    color var(--duration-fast) var(--ease-out);
}

.compare-toggle__btn:hover {
  color: var(--text);
}

.compare-toggle__btn[aria-pressed="true"] {
  color: var(--text);
  background: var(--surface);
  box-shadow: var(--shadow-sm);
}

.compare-toggle__btn:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

.compare-stage {
  position: relative;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-md);
  overflow: hidden;
  background: var(--surface);
  cursor: ew-resize;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
}

.compare-stage__img {
  display: block;
  width: 100%;
  height: auto;
  pointer-events: none;
}

.compare-stage__overlay {
  position: absolute;
  inset: 0;
  overflow: hidden;
  clip-path: inset(0 calc(100% - var(--split, 50%)) 0 0);
  pointer-events: none;
}

.compare-stage__divider {
  position: absolute;
  top: 0;
  bottom: 0;
  left: var(--split, 50%);
  width: 36px;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: ew-resize;
  outline: none;
  z-index: 2;
}

.compare-stage__divider::before {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  left: 50%;
  width: 2px;
  transform: translateX(-50%);
  background: var(--accent);
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.8);
}

.compare-stage__handle {
  position: relative;
  width: 32px;
  height: 32px;
  border-radius: 999px;
  background: var(--accent);
  color: var(--on-accent);
  border: 2px solid var(--surface);
  box-shadow: var(--shadow-handle);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition:
    background-color var(--duration-fast) var(--ease-out),
    transform var(--duration-fast) var(--ease-out);
}

.compare-stage__divider:hover .compare-stage__handle {
  background: var(--accent-hover);
}

.compare-stage__divider:active .compare-stage__handle {
  transform: scale(0.96);
}

.compare-stage__divider:focus-visible .compare-stage__handle {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.compare-labels {
  display: flex;
  justify-content: space-between;
  font-size: 0.75rem;
  font-weight: 500;
  color: var(--text-muted);
  margin-top: var(--space-2);
}

.compare-side-by-side {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: var(--space-3);
}

.compare-figure {
  margin: 0;
  padding: var(--space-2);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--surface);
}

.compare-figure img {
  display: block;
  width: 100%;
  height: auto;
  border: 1px solid var(--border);
  border-radius: var(--radius-xs);
}

.compare-figure figcaption {
  padding: var(--space-2) 0 0;
  font-size: 0.75rem;
  font-weight: 500;
  color: var(--text-muted);
}

.violations-list {
  display: grid;
  gap: var(--space-3);
  margin-top: var(--space-3);
}

.violation-card {
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-md);
  padding: var(--space-4);
  background: var(--surface);
}

.violation-card__header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  margin-bottom: var(--space-2);
}

.violation-card__title {
  margin: 0;
  font-size: 0.875rem;
  font-weight: 600;
  line-height: 1.35;
}

.violation-card__desc {
  margin: 0 0 var(--space-3);
  font-size: 0.875rem;
  line-height: 1.5;
  color: var(--text-secondary);
}

.violation-card__meta {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  align-items: center;
  font-size: 0.75rem;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}

.violation-card code {
  padding: 2px var(--space-2);
  border-radius: var(--radius-xs);
  background: var(--surface-muted);
  border: 1px solid var(--border);
  font-family: var(--font-mono);
  font-size: 0.75rem;
  color: var(--text);
}

.violation-card a {
  color: var(--accent);
  font-weight: 500;
  text-decoration: none;
}

.violation-card a:hover {
  text-decoration: underline;
}

.tag-chip {
  display: inline-flex;
  align-items: center;
  padding: 2px var(--space-2);
  border-radius: var(--radius-xs);
  font-family: var(--font-mono);
  font-size: 0.75rem;
  font-weight: 500;
  background: var(--surface-muted);
  border: 1px solid var(--border);
  color: var(--text-secondary);
}

.empty-state {
  margin: var(--space-3) 0 0;
  padding: var(--space-6);
  text-align: center;
  font-size: 0.875rem;
  color: var(--text-muted);
  background: var(--surface);
  border: 1px dashed var(--border-strong);
  border-radius: var(--radius-md);
}

[hidden] {
  display: none !important;
}
`;

const REPORT_SCRIPT = `
(function () {
  var assetsEl = document.getElementById('allyme-assets');
  var assets = {};
  if (assetsEl && assetsEl.textContent) {
    try {
      assets = JSON.parse(assetsEl.textContent);
    } catch (_err) {
      assets = {};
    }
  }

  var images = document.querySelectorAll('img[data-asset-id]');
  for (var i = 0; i < images.length; i += 1) {
    var img = images[i];
    var assetId = img.getAttribute('data-asset-id');
    if (assetId && Object.prototype.hasOwnProperty.call(assets, assetId)) {
      img.setAttribute('src', assets[assetId]);
    }
  }

  var compareBlocks = document.querySelectorAll('[data-compare-block]');
  for (var j = 0; j < compareBlocks.length; j += 1) {
    (function (block) {
      var buttons = block.querySelectorAll('[data-compare-mode]');
      var sliderPanel = block.querySelector('[data-panel="slider"]');
      var sidePanel = block.querySelector('[data-panel="side"]');
      var divider = block.querySelector('.compare-stage__divider');
      var stage = block.querySelector('.compare-stage');
      var readout = block.querySelector('[data-split-readout]');
      var splitValue = 50;
      var dragging = false;

      function setMode(mode) {
        for (var k = 0; k < buttons.length; k += 1) {
          var isSelected = buttons[k].getAttribute('data-compare-mode') === mode;
          buttons[k].setAttribute('aria-pressed', isSelected ? 'true' : 'false');
        }
        if (sliderPanel && sidePanel) {
          sliderPanel.hidden = mode !== 'slider';
          sidePanel.hidden = mode !== 'side';
        }
      }

      for (var m = 0; m < buttons.length; m += 1) {
        buttons[m].addEventListener('click', function () {
          var mode = this.getAttribute('data-compare-mode');
          if (mode === 'slider' || mode === 'side') {
            setMode(mode);
          }
        });
      }

      function setSplit(value) {
        var pct = Math.max(0, Math.min(100, Math.round(value)));
        splitValue = pct;
        if (stage) {
          stage.style.setProperty('--split', pct + '%');
        }
        if (divider) {
          divider.setAttribute('aria-valuenow', String(pct));
          divider.setAttribute('aria-valuetext', pct + '% antes');
        }
        if (readout) {
          readout.textContent = pct + '%';
        }
      }

      function updateFromClientX(clientX) {
        if (!stage) {
          return;
        }
        var rect = stage.getBoundingClientRect();
        if (rect.width <= 0) {
          return;
        }
        var ratio = ((clientX - rect.left) / rect.width) * 100;
        setSplit(ratio);
      }

      if (stage) {
        setSplit(50);

        stage.addEventListener('pointerdown', function (event) {
          if (event.pointerType === 'mouse' && event.button !== 0) {
            return;
          }
          dragging = true;
          updateFromClientX(event.clientX);
          if (stage.setPointerCapture && typeof event.pointerId === 'number') {
            try {
              stage.setPointerCapture(event.pointerId);
            } catch (_err) {
              // Ignorar si la captura de puntero no está disponible.
            }
          }
          if (divider) {
            divider.focus({ preventScroll: true });
          }
        });

        stage.addEventListener('pointermove', function (event) {
          if (!dragging) {
            return;
          }
          updateFromClientX(event.clientX);
        });

        function stopDragging(event) {
          dragging = false;
          if (stage.releasePointerCapture && typeof event.pointerId === 'number') {
            try {
              if (stage.hasPointerCapture && stage.hasPointerCapture(event.pointerId)) {
                stage.releasePointerCapture(event.pointerId);
              }
            } catch (_err) {
              // Ignorar si ya fue liberado.
            }
          }
        }

        stage.addEventListener('pointerup', stopDragging);
        stage.addEventListener('pointercancel', stopDragging);
        stage.addEventListener('lostpointercapture', function () {
          dragging = false;
        });
      }

      if (divider) {
        divider.addEventListener('keydown', function (event) {
          var step = event.shiftKey ? 10 : 1;
          if (event.key === 'ArrowLeft') {
            event.preventDefault();
            setSplit(splitValue - step);
          } else if (event.key === 'ArrowRight') {
            event.preventDefault();
            setSplit(splitValue + step);
          } else if (event.key === 'Home') {
            event.preventDefault();
            setSplit(0);
          } else if (event.key === 'End') {
            event.preventDefault();
            setSplit(100);
          }
        });
      }
    })(compareBlocks[j]);
  }

  var summaryEl = document.getElementById('allyme-agent-summary');
  var statusEl = document.querySelector('[data-agent-md-status]');
  var copyBtn = document.querySelector('[data-action="copy-agent-md"]');
  var downloadBtn = document.querySelector('[data-action="download-agent-md"]');
  var summaryText = '';

  if (summaryEl && summaryEl.textContent) {
    try {
      var parsedSummary = JSON.parse(summaryEl.textContent);
      if (typeof parsedSummary === 'string') {
        summaryText = parsedSummary;
      }
    } catch (_err) {
      summaryText = '';
    }
  }

  var statusTimer = 0;
  function announceStatus(message) {
    if (!statusEl) {
      return;
    }
    statusEl.textContent = message;
    if (statusTimer) {
      window.clearTimeout(statusTimer);
    }
    statusTimer = window.setTimeout(function () {
      if (statusEl.textContent === message) {
        statusEl.textContent = '';
      }
    }, 3000);
  }

  function fallbackCopyText(text) {
    var textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    var ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (_err) {
      ok = false;
    }
    document.body.removeChild(textarea);
    return ok;
  }

  if (copyBtn) {
    copyBtn.addEventListener('click', function () {
      if (!summaryText) {
        announceStatus('No hay resumen Markdown disponible.');
        return;
      }
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(summaryText).then(
          function () {
            announceStatus('Copiado al portapapeles');
          },
          function () {
            announceStatus(
              fallbackCopyText(summaryText)
                ? 'Copiado al portapapeles'
                : 'No se pudo copiar el resumen.',
            );
          },
        );
        return;
      }
      announceStatus(
        fallbackCopyText(summaryText)
          ? 'Copiado al portapapeles'
          : 'No se pudo copiar el resumen.',
      );
    });
  }

  if (downloadBtn) {
    downloadBtn.addEventListener('click', function () {
      if (!summaryText) {
        announceStatus('No hay resumen Markdown disponible.');
        return;
      }
      var filename = downloadBtn.getAttribute('data-filename') || 'agent-summary.md';
      try {
        var blob = new Blob([summaryText], { type: 'text/markdown;charset=utf-8' });
        var url = URL.createObjectURL(blob);
        var link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.setTimeout(function () {
          URL.revokeObjectURL(url);
        }, 0);
        announceStatus('Resumen descargado');
      } catch (_err) {
        announceStatus('No se pudo descargar el resumen.');
      }
    });
  }
})();
`;

function renderViolationCard(violation: A11yViolation): string {
  const impactLabel = formatImpactEs(violation.impact);
  const safeHelpUrl = sanitizeHttpUrl(violation.helpUrl);
  const tagsMarkup = violation.wcagTags
    .map((rawTag) => {
      const formatted = formatWcagTag(rawTag);
      const label = formatted === rawTag ? rawTag : `${formatted} (${rawTag})`;
      return `<span class="tag-chip">${escapeHtml(label)}</span>`;
    })
    .join('');

  const boundingBoxMarkup = violation.boundingBox
    ? `<span>Área: <code>x=${Math.round(violation.boundingBox.x)}, y=${Math.round(violation.boundingBox.y)}, ${Math.round(violation.boundingBox.width)}×${Math.round(violation.boundingBox.height)} px</code></span>`
    : '';

  const helpLinkMarkup = safeHelpUrl
    ? `<a href="${escapeHtml(safeHelpUrl)}" target="_blank" rel="noopener noreferrer">Documentación de la regla</a>`
    : '';

  return `<article class="violation-card violation-card--${escapeHtml(violation.impact)}">
  <div class="violation-card__header">
    <span class="badge badge--${escapeHtml(violation.impact)}">${escapeHtml(impactLabel)}</span>
    <h5 class="violation-card__title">${escapeHtml(violation.help)}</h5>
    <code>${escapeHtml(violation.id)}</code>
  </div>
  <p class="violation-card__desc">${escapeHtml(violation.description)}</p>
  <div class="violation-card__meta">
    <span>Selector: <code>${escapeHtml(violation.selector)}</code></span>
    ${boundingBoxMarkup}
    ${tagsMarkup}
    ${helpLinkMarkup}
  </div>
</article>`;
}

function renderComparisonBlock(step: ReportStepView, _compareId: string): string {
  const { beforeAssetId, afterAssetId } = step;

  if (beforeAssetId === undefined && afterAssetId === undefined) {
    return '';
  }

  if (beforeAssetId !== undefined && afterAssetId !== undefined) {
    return `<div class="compare-block" data-compare-block>
  <div class="compare-toolbar">
    <div class="compare-toggle" role="group" aria-label="Modo de comparativa antes y después">
      <button type="button" class="compare-toggle__btn" data-compare-mode="slider" aria-pressed="true">Deslizador</button>
      <button type="button" class="compare-toggle__btn" data-compare-mode="side" aria-pressed="false">Lado a lado</button>
    </div>
    <span class="badge badge--neutral badge--mono" data-split-readout>50%</span>
  </div>
  <div data-panel="slider">
    <div class="compare-stage" style="--split: 50%">
      <img class="compare-stage__img" data-asset-id="${escapeHtml(afterAssetId)}" alt="Captura después de ${escapeHtml(step.label)}" draggable="false">
      <div class="compare-stage__overlay">
        <img class="compare-stage__img" data-asset-id="${escapeHtml(beforeAssetId)}" alt="Captura antes de ${escapeHtml(step.label)}" draggable="false">
      </div>
      <div class="compare-stage__divider" role="slider" tabindex="0" aria-label="Comparativa antes y después" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50" aria-valuetext="50% antes">
        <span class="compare-stage__handle" aria-hidden="true"><svg viewBox="0 0 16 16" width="16" height="16" fill="none"><path d="M6 4.5 2.5 8 6 11.5M10 4.5 13.5 8 10 11.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
      </div>
    </div>
    <div class="compare-labels" aria-hidden="true">
      <span>Antes</span>
      <span>Después</span>
    </div>
  </div>
  <div data-panel="side" hidden>
    <div class="compare-side-by-side">
      <figure class="compare-figure">
        <img data-asset-id="${escapeHtml(beforeAssetId)}" alt="Captura antes de ${escapeHtml(step.label)}">
        <figcaption>Antes</figcaption>
      </figure>
      <figure class="compare-figure">
        <img data-asset-id="${escapeHtml(afterAssetId)}" alt="Captura después de ${escapeHtml(step.label)}">
        <figcaption>Después</figcaption>
      </figure>
    </div>
  </div>
</div>`;
  }

  const assetId = beforeAssetId ?? afterAssetId;
  const caption = beforeAssetId !== undefined ? 'Antes' : 'Después';
  if (assetId === undefined) {
    return '';
  }

  return `<div class="compare-block">
  <figure class="compare-figure">
    <img data-asset-id="${escapeHtml(assetId)}" alt="Captura ${escapeHtml(caption.toLowerCase())} de ${escapeHtml(step.label)}">
    <figcaption>${escapeHtml(caption)}</figcaption>
  </figure>
</div>`;
}

function renderStep(step: ReportStepView, testIndex: number, stepIndex: number): string {
  const errorMarkup = step.errorMessage
    ? `<p class="step-error">${escapeHtml(step.errorMessage)}</p>`
    : '';
  const comparisonMarkup = renderComparisonBlock(step, `${testIndex}-${stepIndex}`);
  const violationsMarkup =
    step.violations.length > 0
      ? `<div class="violations-list">${step.violations.map(renderViolationCard).join('\n')}</div>`
      : '';

  return `<div class="step-card">
  <div class="step-card__header">
    <h4 class="step-card__title">${escapeHtml(step.label)}</h4>
    <div class="step-card__meta">
      <span class="badge badge--${escapeHtml(step.status)}">${escapeHtml(formatStepStatusEs(step.status))}</span>
      <span class="badge badge--neutral badge--mono">${escapeHtml(formatDurationMs(step.durationMs))}</span>
    </div>
  </div>
  ${errorMarkup}
  ${comparisonMarkup}
  ${violationsMarkup}
</div>`;
}

function renderVideoNote(video: ReportVideoView | undefined): string {
  if (video === undefined) {
    return '';
  }
  if (video.missing) {
    return `<p class="video-note video-note--warn">Vídeo no disponible en disco: <code>${escapeHtml(video.fileName)}</code>.</p>`;
  }
  if (video.oversized) {
    const sizeText = video.sizeBytes !== undefined ? ` (${formatMiB(video.sizeBytes)})` : '';
    return `<p class="video-note video-note--warn">Vídeo demasiado grande para adjuntar en GitHub PR Artifacts: <code>${escapeHtml(video.fileName)}</code>${escapeHtml(sizeText)}.</p>`;
  }
  const sizeText = video.sizeBytes !== undefined ? ` (${formatMiB(video.sizeBytes)})` : '';
  return `<p class="video-note">Vídeo adjunto en el artefacto Markdown compañero: <code>${escapeHtml(video.fileName)}</code>${escapeHtml(sizeText)}.</p>`;
}

function renderTest(test: ReportTestView, testIndex: number): string {
  const stepsMarkup =
    test.steps.length > 0
      ? test.steps.map((step, stepIndex) => renderStep(step, testIndex, stepIndex)).join('\n')
      : '<p class="empty-state">Este test no registró pasos.</p>';

  return `<section class="test-card">
  <div class="test-card__header">
    <h3 class="test-card__title">${escapeHtml(test.name)}</h3>
    <div class="test-card__meta">
      <span class="badge badge--${escapeHtml(test.status)}">${escapeHtml(formatTestStatusEs(test.status))}</span>
      <span class="badge badge--neutral badge--mono">${escapeHtml(formatDurationMs(test.durationMs))}</span>
    </div>
  </div>
  ${renderVideoNote(test.video)}
  ${stepsMarkup}
</section>`;
}

export interface RenderHtmlReportOptions {
  agentMarkdown?: string;
}

function buildAgentSummaryFilename(runId: string): string {
  const safeId = runId.replaceAll(/[^a-zA-Z0-9._-]/g, '-').replaceAll(/-+/g, '-');
  const trimmed = safeId.replace(/^-+|-+$/g, '');
  return trimmed.length > 0 ? `allyme-resumen-${trimmed}.md` : 'agent-summary.md';
}

export function renderHtmlReport(
  model: ReportViewModel,
  options: RenderHtmlReportOptions = {},
): string {
  const warningsMarkup =
    model.warnings.length > 0
      ? `<section class="warnings-box" aria-label="Avisos del informe">
  <h2>Avisos</h2>
  <ul>
    ${model.warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join('\n    ')}
  </ul>
</section>`
      : '';

  const testsMarkup =
    model.tests.length > 0
      ? model.tests.map((test, index) => renderTest(test, index)).join('\n')
      : '<p class="empty-state">No se ejecutaron tests en este plan.</p>';

  const assetJson = serializeJsonForScript(model.assets);
  const agentMarkdown = options.agentMarkdown ?? '';
  const agentSummaryJson = serializeJsonForScript(agentMarkdown);
  const agentSummaryFilename = buildAgentSummaryFilename(model.runId);
  const finishedText = model.finishedAt ? ` · Fin: ${escapeHtml(model.finishedAt)}` : '';
  const actionsMarkup =
    agentMarkdown.length > 0
      ? `<div class="report-actions" role="group" aria-label="Resumen Markdown para agentes">
        <button type="button" class="report-action-btn report-action-btn--primary" data-action="copy-agent-md">Copiar Markdown</button>
        <button type="button" class="report-action-btn" data-action="download-agent-md" data-filename="${escapeHtml(agentSummaryFilename)}">Descargar .md</button>
        <p class="report-actions__status" role="status" aria-live="polite" data-agent-md-status></p>
      </div>`
      : '';

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <title>Informe de accesibilidad — ${escapeHtml(model.planName)}</title>
  <style>${REPORT_STYLES}</style>
</head>
<body>
  <main>
    <header class="report-header">
      <div class="report-header__top">
        <h1 class="report-title">${escapeHtml(model.planName)}</h1>
        <div class="report-header__badges">
          <span class="badge badge--${escapeHtml(model.status)}">${escapeHtml(formatRunStatusEs(model.status))}</span>
          <span class="badge badge--neutral">${escapeHtml(model.imageFormatLabel)}</span>
        </div>
      </div>
      <p class="report-meta">Ejecución: <code>${escapeHtml(model.runId)}</code> · Plan: <code>${escapeHtml(model.planId)}</code> · Inicio: ${escapeHtml(model.startedAt)}${finishedText}</p>
      ${actionsMarkup}
      <div class="summary-grid">
        <div class="summary-card">
          <span class="summary-card__label">Tests totales</span>
          <span class="summary-card__value">${model.summary.totalTests}</span>
        </div>
        <div class="summary-card">
          <span class="summary-card__label">Pasados</span>
          <span class="summary-card__value">${model.summary.passedTests}</span>
        </div>
        <div class="summary-card">
          <span class="summary-card__label">Fallidos</span>
          <span class="summary-card__value">${model.summary.failedTests}</span>
        </div>
        <div class="summary-card">
          <span class="summary-card__label">Violaciones WCAG</span>
          <span class="summary-card__value">${model.summary.totalViolations}</span>
        </div>
        <div class="summary-card">
          <span class="summary-card__label">Duración total</span>
          <span class="summary-card__value">${escapeHtml(formatDurationMs(model.summary.totalDurationMs))}</span>
        </div>
      </div>
    </header>
    ${warningsMarkup}
    ${testsMarkup}
  </main>
  <script id="allyme-assets" type="application/json">${assetJson}</script>
  <script id="allyme-agent-summary" type="application/json">${agentSummaryJson}</script>
  <script>${REPORT_SCRIPT}</script>
</body>
</html>
`;
}
