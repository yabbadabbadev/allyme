import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type {
  A11yImpact,
  A11yViolation,
  AllymeLocale,
  AxeCheckStep,
  BoundingBox,
} from '@allyme/contracts';
import { AxeBuilder } from '@axe-core/playwright';
import axe from 'axe-core';
import type { Locale } from 'axe-core';
import type { Page } from 'playwright';

const require = createRequire(import.meta.url);

let cachedSpanishAxeSource: string | null = null;

function getLocalizedAxeSource(locale: AllymeLocale): string | undefined {
  if (locale !== 'es') {
    return undefined;
  }
  if (cachedSpanishAxeSource !== null) {
    return cachedSpanishAxeSource;
  }
  const localePath = require.resolve('axe-core/locales/es.json');
  const rawLocale = readFileSync(localePath, 'utf8');
  const parsedLocale = JSON.parse(rawLocale) as Locale;
  cachedSpanishAxeSource = `${axe.source}\n;axe.configure({ locale: ${JSON.stringify(parsedLocale)} });`;
  return cachedSpanishAxeSource;
}

function normalizeImpact(impact: string | null | undefined): A11yImpact {
  if (
    impact === 'minor' ||
    impact === 'moderate' ||
    impact === 'serious' ||
    impact === 'critical'
  ) {
    return impact;
  }
  return 'moderate';
}

function extractNodeSelector(target: readonly unknown[]): string {
  const stringParts = target.filter((part): part is string => typeof part === 'string');
  if (stringParts.length > 0) {
    return stringParts.join(' ');
  }
  return '';
}

async function resolveBoundingBox(page: Page, selector: string): Promise<BoundingBox | undefined> {
  if (!selector) {
    return undefined;
  }
  try {
    const box = await page.locator(selector).first().boundingBox({ timeout: 500 });
    if (!box || box.width <= 0 || box.height <= 0) {
      return undefined;
    }
    return {
      x: Math.round(box.x),
      y: Math.round(box.y),
      width: Math.round(box.width),
      height: Math.round(box.height),
    };
  } catch {
    return undefined;
  }
}

export interface RunAxeCheckOptions {
  page: Page;
  step: AxeCheckStep;
  locale: AllymeLocale;
}

export async function runAxeCheck(options: RunAxeCheckOptions): Promise<A11yViolation[]> {
  const axeSource = getLocalizedAxeSource(options.locale);
  const builder = new AxeBuilder({ page: options.page, axeSource });

  if (options.step.selector) {
    builder.include(options.step.selector);
  }
  if (options.step.tags && options.step.tags.length > 0) {
    builder.withTags(options.step.tags);
  }

  const results = await builder.analyze();
  const violations: A11yViolation[] = [];

  for (const result of results.violations) {
    const impact = normalizeImpact(result.impact);

    if (result.nodes.length === 0) {
      violations.push({
        id: result.id,
        impact,
        description: result.description,
        help: result.help,
        helpUrl: result.helpUrl,
        wcagTags: [...result.tags],
        selector: '',
      });
      continue;
    }

    for (const node of result.nodes) {
      const selector = extractNodeSelector(node.target);
      const boundingBox = await resolveBoundingBox(options.page, selector);

      const violation: A11yViolation = {
        id: result.id,
        impact,
        description: result.description,
        help: result.help,
        helpUrl: result.helpUrl,
        wcagTags: [...result.tags],
        selector,
      };
      if (boundingBox !== undefined) {
        violation.boundingBox = boundingBox;
      }
      violations.push(violation);
    }
  }

  return violations;
}
