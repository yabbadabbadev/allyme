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
:root {
  color-scheme: light dark;
  --bg-light: #f6f7f9;
  --surface-light: #ffffff;
  --surface-muted-light: #eef1f5;
  --border-light: #d5dbe3;
  --text-light: #161b22;
  --text-muted-light: #4b5563;
  --accent-light: #0f5cc0;
  --pass-light: #157347;
  --pass-bg-light: #e7f6ee;
  --fail-light: #b42318;
  --fail-bg-light: #fdeceb;
  --warn-light: #9a5700;
  --warn-bg-light: #fff4e0;
  --info-light: #175cd3;
  --info-bg-light: #e8f1ff;

  --bg-dark: #0f141b;
  --surface-dark: #161d27;
  --surface-muted-dark: #1e2734;
  --border-dark: #2f3b4c;
  --text-dark: #f0f4f8;
  --text-muted-dark: #a6b2c2;
  --accent-dark: #6cb0ff;
  --pass-dark: #4ade80;
  --pass-bg-dark: #102a1d;
  --fail-dark: #f87171;
  --fail-bg-dark: #331618;
  --warn-dark: #fbbf24;
  --warn-bg-dark: #30220c;
  --info-dark: #7db4ff;
  --info-bg-dark: #14253e;

  --bg: var(--bg-light);
  --surface: var(--surface-light);
  --surface-muted: var(--surface-muted-light);
  --border: var(--border-light);
  --text: var(--text-light);
  --text-muted: var(--text-muted-light);
  --accent: var(--accent-light);
  --pass: var(--pass-light);
  --pass-bg: var(--pass-bg-light);
  --fail: var(--fail-light);
  --fail-bg: var(--fail-bg-light);
  --warn: var(--warn-light);
  --warn-bg: var(--warn-bg-light);
  --info: var(--info-light);
  --info-bg: var(--info-bg-light);
}

@media (prefers-color-scheme: dark) {
  :root {
    --bg: var(--bg-dark);
    --surface: var(--surface-dark);
    --surface-muted: var(--surface-muted-dark);
    --border: var(--border-dark);
    --text: var(--text-dark);
    --text-muted: var(--text-muted-dark);
    --accent: var(--accent-dark);
    --pass: var(--pass-dark);
    --pass-bg: var(--pass-bg-dark);
    --fail: var(--fail-dark);
    --fail-bg: var(--fail-bg-dark);
    --warn: var(--warn-dark);
    --warn-bg: var(--warn-bg-dark);
    --info: var(--info-dark);
    --info-bg: var(--info-bg-dark);
  }
}

@supports (color: light-dark(white, black)) {
  :root {
    --bg: light-dark(var(--bg-light), var(--bg-dark));
    --surface: light-dark(var(--surface-light), var(--surface-dark));
    --surface-muted: light-dark(var(--surface-muted-light), var(--surface-muted-dark));
    --border: light-dark(var(--border-light), var(--border-dark));
    --text: light-dark(var(--text-light), var(--text-dark));
    --text-muted: light-dark(var(--text-muted-light), var(--text-muted-dark));
    --accent: light-dark(var(--accent-light), var(--accent-dark));
    --pass: light-dark(var(--pass-light), var(--pass-dark));
    --pass-bg: light-dark(var(--pass-bg-light), var(--pass-bg-dark));
    --fail: light-dark(var(--fail-light), var(--fail-dark));
    --fail-bg: light-dark(var(--fail-bg-light), var(--fail-bg-dark));
    --warn: light-dark(var(--warn-light), var(--warn-dark));
    --warn-bg: light-dark(var(--warn-bg-light), var(--warn-bg-dark));
    --info: light-dark(var(--info-light), var(--info-dark));
    --info-bg: light-dark(var(--info-bg-light), var(--info-bg-dark));
  }
}

* {
  box-sizing: border-box;
}

body {
  margin: 0;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  line-height: 1.5;
  color: var(--text);
  background: var(--bg);
}

main {
  max-width: 1120px;
  margin: 0 auto;
  padding: 24px 16px 48px;
}

.report-header {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 20px;
  margin-bottom: 20px;
}

.report-header__top {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}

.report-title {
  margin: 0;
  font-size: 1.5rem;
}

.report-meta {
  margin: 8px 0 0;
  color: var(--text-muted);
  font-size: 0.9rem;
}

.report-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 14px;
}

.report-action-btn {
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 14px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface-muted);
  color: var(--text);
  font: inherit;
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
}

.report-action-btn:hover {
  border-color: var(--accent);
}

.report-action-btn:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.report-action-btn--primary {
  background: var(--accent);
  border-color: var(--accent);
  color: #ffffff;
}

.report-actions__status {
  margin: 0;
  font-size: 0.85rem;
  color: var(--text-muted);
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 12px;
  margin-top: 16px;
}

.summary-card {
  background: var(--surface-muted);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 12px;
}

.summary-card__label {
  display: block;
  font-size: 0.8rem;
  color: var(--text-muted);
}

.summary-card__value {
  font-size: 1.35rem;
  font-weight: 700;
}

.badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border-radius: 999px;
  padding: 2px 10px;
  font-size: 0.8rem;
  font-weight: 600;
  border: 1px solid transparent;
}

.badge--passed { color: var(--pass); background: var(--pass-bg); border-color: var(--pass); }
.badge--failed, .badge--critical { color: var(--fail); background: var(--fail-bg); border-color: var(--fail); }
.badge--serious, .badge--stopped { color: var(--warn); background: var(--warn-bg); border-color: var(--warn); }
.badge--moderate, .badge--running { color: var(--info); background: var(--info-bg); border-color: var(--info); }
.badge--minor, .badge--pending, .badge--skipped, .badge--neutral {
  color: var(--text-muted);
  background: var(--surface-muted);
  border-color: var(--border);
}

.warnings-box {
  background: var(--warn-bg);
  border: 1px solid var(--warn);
  border-radius: 10px;
  padding: 14px 18px;
  margin-bottom: 20px;
}

.warnings-box h2 {
  margin: 0 0 8px;
  font-size: 1rem;
  color: var(--warn);
}

.warnings-box ul {
  margin: 0;
  padding-left: 20px;
}

.test-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 20px;
  margin-bottom: 18px;
}

.test-card__header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--border);
}

.test-card__title {
  margin: 0;
  font-size: 1.15rem;
}

.video-note {
  margin: 12px 0 0;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--surface-muted);
  border: 1px solid var(--border);
  font-size: 0.9rem;
}

.video-note--warn {
  background: var(--warn-bg);
  border-color: var(--warn);
}

.step-card {
  margin-top: 16px;
  padding: 14px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--bg);
}

.step-card__header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.step-card__title {
  margin: 0;
  font-size: 1rem;
}

.step-error {
  margin: 10px 0 0;
  padding: 10px 12px;
  border-radius: 8px;
  color: var(--fail);
  background: var(--fail-bg);
  border: 1px solid var(--fail);
  font-size: 0.9rem;
}

.compare-block {
  margin-top: 12px;
}

.compare-toolbar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
}

.compare-toggle {
  display: inline-flex;
  border: 1px solid var(--border);
  border-radius: 8px;
  overflow: hidden;
  background: var(--surface);
}

.compare-toggle__btn {
  appearance: none;
  border: 0;
  padding: 6px 12px;
  font: inherit;
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--text);
  background: transparent;
  cursor: pointer;
}

.compare-toggle__btn[aria-pressed="true"] {
  color: #ffffff;
  background: var(--accent);
}

.compare-toggle__btn:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

.compare-stage {
  position: relative;
  border: 1px solid var(--border);
  border-radius: 8px;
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
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.7);
}

.compare-stage__handle {
  position: relative;
  width: 36px;
  height: 36px;
  border-radius: 999px;
  background: var(--accent);
  color: #ffffff;
  border: 2px solid #ffffff;
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.35);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 14px;
  font-weight: 700;
  line-height: 1;
  letter-spacing: 1px;
}

.compare-stage__divider:focus-visible .compare-stage__handle {
  outline: 3px solid var(--accent);
  outline-offset: 3px;
}

.compare-labels {
  display: flex;
  justify-content: space-between;
  font-size: 0.8rem;
  color: var(--text-muted);
  margin-top: 6px;
}

.compare-side-by-side {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 12px;
}

.compare-figure {
  margin: 0;
  border: 1px solid var(--border);
  border-radius: 8px;
  overflow: hidden;
  background: var(--surface);
}

.compare-figure img {
  display: block;
  width: 100%;
  height: auto;
}

.compare-figure figcaption {
  padding: 6px 10px;
  font-size: 0.85rem;
  color: var(--text-muted);
  border-top: 1px solid var(--border);
}

.violations-list {
  display: grid;
  gap: 10px;
  margin-top: 12px;
}

.violation-card {
  border: 1px solid var(--border);
  border-left: 4px solid var(--warn);
  border-radius: 8px;
  padding: 12px;
  background: var(--surface);
}

.violation-card--critical { border-left-color: var(--fail); }
.violation-card--serious { border-left-color: var(--warn); }
.violation-card--moderate { border-left-color: var(--info); }
.violation-card--minor { border-left-color: var(--text-muted); }

.violation-card__header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}

.violation-card__title {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 700;
}

.violation-card__desc {
  margin: 4px 0 8px;
  font-size: 0.9rem;
}

.violation-card__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  font-size: 0.82rem;
  color: var(--text-muted);
}

.violation-card code {
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--surface-muted);
  border: 1px solid var(--border);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  color: var(--text);
}

.violation-card a {
  color: var(--accent);
}

.tag-chip {
  display: inline-block;
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 0.75rem;
  background: var(--surface-muted);
  border: 1px solid var(--border);
  color: var(--text);
}

.empty-state {
  padding: 20px;
  text-align: center;
  color: var(--text-muted);
  background: var(--surface);
  border: 1px dashed var(--border);
  border-radius: 10px;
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
    <span class="badge badge--neutral" data-split-readout>50%</span>
  </div>
  <div data-panel="slider">
    <div class="compare-stage" style="--split: 50%">
      <img class="compare-stage__img" data-asset-id="${escapeHtml(afterAssetId)}" alt="Captura después de ${escapeHtml(step.label)}" draggable="false">
      <div class="compare-stage__overlay">
        <img class="compare-stage__img" data-asset-id="${escapeHtml(beforeAssetId)}" alt="Captura antes de ${escapeHtml(step.label)}" draggable="false">
      </div>
      <div class="compare-stage__divider" role="slider" tabindex="0" aria-label="Comparativa antes y después" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50" aria-valuetext="50% antes">
        <span class="compare-stage__handle" aria-hidden="true">‹›</span>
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
    <div>
      <span class="badge badge--${escapeHtml(step.status)}">${escapeHtml(formatStepStatusEs(step.status))}</span>
      <span class="badge badge--neutral">${escapeHtml(formatDurationMs(step.durationMs))}</span>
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
    <div>
      <span class="badge badge--${escapeHtml(test.status)}">${escapeHtml(formatTestStatusEs(test.status))}</span>
      <span class="badge badge--neutral">${escapeHtml(formatDurationMs(test.durationMs))}</span>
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
        <div>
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
