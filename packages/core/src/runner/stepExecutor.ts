import { join } from 'node:path';
import type { A11yViolation, AllymeLocale, StepArtifact, TestStep } from '@allyme/contracts';
import type { Page } from 'playwright';
import { runAxeCheck } from './axeRunner.ts';
import { captureAnnotatedScreenshot, captureScreenshot } from './screenshotAnnotator.ts';

export const DEFAULT_STEP_TIMEOUT_MS = 10_000;

export interface ExecuteStepOptions {
  page: Page;
  step: TestStep;
  baseUrl: string;
  locale: AllymeLocale;
  screenshotDir: string;
  stepTimeoutMs: number;
  stepIndex: number;
}

export function sanitizePathSegment(segment: string): string {
  const cleaned = segment.replaceAll(/[^a-zA-Z0-9_-]/g, '-').slice(0, 64);
  return cleaned || 'item';
}

function resolveStepUrl(baseUrl: string, stepUrl: string): string {
  if (/^https?:\/\//i.test(stepUrl)) {
    return stepUrl;
  }
  return new URL(stepUrl, baseUrl).toString();
}

function formatViolationsSummary(violations: A11yViolation[], locale: AllymeLocale): string {
  const count = violations.length;
  if (locale === 'en') {
    return count === 1
      ? 'Detected 1 WCAG accessibility issue.'
      : `Detected ${count} WCAG accessibility issues.`;
  }
  return count === 1
    ? 'Se detectó 1 problema de accesibilidad WCAG.'
    : `Se detectaron ${count} problemas de accesibilidad WCAG.`;
}

function formatStepError(
  error: unknown,
  step: TestStep,
  baseUrl: string,
  locale: AllymeLocale,
  timeoutMs: number,
): string {
  const rawMessage = error instanceof Error ? error.message : String(error);

  if (/HTTP\s+[45]\d{2}/i.test(rawMessage)) {
    return rawMessage;
  }

  if (
    /ERR_CONNECTION_REFUSED|ERR_NAME_NOT_RESOLVED|ERR_CONNECTION_RESET|ECONNREFUSED|ERR_CONNECTION_FAILED/i.test(
      rawMessage,
    )
  ) {
    const targetUrl = step.type === 'navigate' ? resolveStepUrl(baseUrl, step.url) : baseUrl;
    if (locale === 'en') {
      return `Could not connect to URL "${targetUrl}". Check that the site is running and reachable.`;
    }
    return `No se pudo conectar con la URL "${targetUrl}". Comprueba que el sitio esté activo y accesible.`;
  }

  const isTimeout =
    (error instanceof Error && error.name === 'TimeoutError') || /timeout/i.test(rawMessage);
  if (isTimeout) {
    const effectiveTimeout = step.type === 'waitFor' ? (step.timeoutMs ?? timeoutMs) : timeoutMs;
    if (locale === 'en') {
      return `Timed out after ${effectiveTimeout} ms during step "${step.label}".`;
    }
    return `Se superó el tiempo de espera (${effectiveTimeout} ms) en el paso "${step.label}".`;
  }

  if (locale === 'en') {
    return `Could not complete step "${step.label}": ${rawMessage}`;
  }
  return `No se pudo completar el paso "${step.label}": ${rawMessage}`;
}

async function captureBestEffort(
  page: Page,
  filePath: string,
  timeoutMs: number,
): Promise<string | undefined> {
  try {
    return await captureScreenshot(page, filePath, Math.min(timeoutMs, 1000));
  } catch {
    return undefined;
  }
}

export async function executeStep(options: ExecuteStepOptions): Promise<StepArtifact> {
  const { page, step, baseUrl, locale, screenshotDir, stepTimeoutMs, stepIndex } = options;
  const startedAt = Date.now();
  const shouldCapture = step.captureScreenshots !== false;
  const filePrefix = `${String(stepIndex + 1).padStart(2, '0')}-${sanitizePathSegment(step.id)}`;
  const beforePath = join(screenshotDir, `${filePrefix}-before.png`);
  const afterPath = join(screenshotDir, `${filePrefix}-after.png`);

  let beforeScreenshotPath: string | undefined;
  let afterScreenshotPath: string | undefined;
  let violations: A11yViolation[] = [];

  if (shouldCapture) {
    beforeScreenshotPath = await captureBestEffort(page, beforePath, stepTimeoutMs);
  }

  try {
    switch (step.type) {
      case 'navigate': {
        const targetUrl = resolveStepUrl(baseUrl, step.url);
        const response = await page.goto(targetUrl, {
          waitUntil: 'load',
          timeout: stepTimeoutMs,
        });
        if (response !== null && response.status() >= 400) {
          const status = response.status();
          const message =
            locale === 'en'
              ? `The page returned HTTP ${status} when navigating to ${targetUrl}.`
              : `La página respondió con un error HTTP ${status} al navegar a ${targetUrl}.`;
          throw new Error(message);
        }
        break;
      }
      case 'click': {
        await page.locator(step.selector).first().click({ timeout: stepTimeoutMs });
        break;
      }
      case 'fill': {
        await page.locator(step.selector).first().fill(step.value, { timeout: stepTimeoutMs });
        break;
      }
      case 'press': {
        if (step.selector) {
          await page.locator(step.selector).first().press(step.key, { timeout: stepTimeoutMs });
        } else {
          await page.keyboard.press(step.key);
        }
        break;
      }
      case 'waitFor': {
        const timeout = step.timeoutMs ?? stepTimeoutMs;
        if (step.selector) {
          await page
            .locator(step.selector)
            .first()
            .waitFor({ state: step.state ?? 'visible', timeout });
        } else {
          await page.waitForTimeout(timeout);
        }
        break;
      }
      case 'axeCheck': {
        violations = await runAxeCheck({ page, step, locale });
        break;
      }
    }

    if (shouldCapture) {
      afterScreenshotPath =
        step.type === 'axeCheck' && violations.length > 0
          ? await captureAnnotatedScreenshot(page, afterPath, violations)
          : await captureScreenshot(page, afterPath);
    }

    const hasViolations = step.type === 'axeCheck' && violations.length > 0;
    const artifact: StepArtifact = {
      stepId: step.id,
      label: step.label,
      status: hasViolations ? 'failed' : 'passed',
      durationMs: Date.now() - startedAt,
      violations,
    };
    if (beforeScreenshotPath !== undefined) {
      artifact.beforeScreenshotPath = beforeScreenshotPath;
    }
    if (afterScreenshotPath !== undefined) {
      artifact.afterScreenshotPath = afterScreenshotPath;
    }
    if (hasViolations) {
      artifact.errorMessage = formatViolationsSummary(violations, locale);
    }
    return artifact;
  } catch (error) {
    if (shouldCapture) {
      afterScreenshotPath = await captureBestEffort(page, afterPath, stepTimeoutMs);
    }
    const artifact: StepArtifact = {
      stepId: step.id,
      label: step.label,
      status: 'failed',
      durationMs: Date.now() - startedAt,
      errorMessage: formatStepError(error, step, baseUrl, locale, stepTimeoutMs),
      violations,
    };
    if (beforeScreenshotPath !== undefined) {
      artifact.beforeScreenshotPath = beforeScreenshotPath;
    }
    if (afterScreenshotPath !== undefined) {
      artifact.afterScreenshotPath = afterScreenshotPath;
    }
    return artifact;
  }
}
