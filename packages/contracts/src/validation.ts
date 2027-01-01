import type {
  AllymeLocale,
  BaseTestStep,
  TestCase,
  TestPlan,
  TestStep,
  WaitForState,
} from './plan.js';

export type TestPlanValidationResult =
  | { ok: true; plan: TestPlan }
  | { ok: false; errors: string[] };

const VALID_LOCALES = new Set<string>(['es', 'en']);
const VALID_WAIT_STATES = new Set<string>(['attached', 'detached', 'visible', 'hidden']);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

const isValidHttpUrl = (value: string): boolean => {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

const RELATIVE_BASE_URL = 'https://example.com';

const isValidStepUrl = (value: string): boolean => {
  if (value.startsWith('/')) {
    if (value.startsWith('//') || value.startsWith('/\\')) {
      return false;
    }
    try {
      const parsed = new URL(value, RELATIVE_BASE_URL);
      return parsed.origin === RELATIVE_BASE_URL;
    } catch {
      return false;
    }
  }
  return isValidHttpUrl(value);
};

const validateOptionalBoolean = (
  record: Record<string, unknown>,
  field: string,
  path: string,
  errors: string[],
): boolean | undefined => {
  const value = record[field];
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== 'boolean') {
    errors.push(`${path}.${field} debe ser un booleano.`);
    return undefined;
  }
  return value;
};

const validateStep = (rawStep: unknown, path: string, errors: string[]): TestStep | null => {
  if (!isRecord(rawStep)) {
    errors.push(`${path} debe ser un objeto.`);
    return null;
  }

  const initialErrorCount = errors.length;

  const id = rawStep['id'];
  if (!isNonEmptyString(id)) {
    errors.push(`${path}.id es obligatorio y debe ser texto no vacío.`);
  }

  const label = rawStep['label'];
  if (!isNonEmptyString(label)) {
    errors.push(`${path}.label es obligatorio y debe ser texto no vacío.`);
  }

  const captureScreenshots = validateOptionalBoolean(rawStep, 'captureScreenshots', path, errors);
  const type = rawStep['type'];

  if (!isNonEmptyString(type)) {
    errors.push(`${path}.type es obligatorio y debe ser texto no vacío.`);
    return null;
  }

  const base: BaseTestStep = {
    id: isNonEmptyString(id) ? id : '',
    label: isNonEmptyString(label) ? label : '',
    ...(captureScreenshots !== undefined ? { captureScreenshots } : {}),
  };

  let step: TestStep | null = null;

  switch (type) {
    case 'navigate': {
      const url = rawStep['url'];
      if (!isNonEmptyString(url) || !isValidStepUrl(url)) {
        errors.push(
          `${path}.url es obligatorio y debe ser una ruta relativa ('/...') o URL http/https válida.`,
        );
      } else {
        step = { ...base, type: 'navigate', url };
      }
      break;
    }
    case 'click': {
      const selector = rawStep['selector'];
      if (!isNonEmptyString(selector)) {
        errors.push(`${path}.selector es obligatorio y debe ser texto no vacío.`);
      } else {
        step = { ...base, type: 'click', selector };
      }
      break;
    }
    case 'fill': {
      const selector = rawStep['selector'];
      const value = rawStep['value'];
      if (!isNonEmptyString(selector)) {
        errors.push(`${path}.selector es obligatorio y debe ser texto no vacío.`);
      }
      if (typeof value !== 'string') {
        errors.push(`${path}.value es obligatorio y debe ser texto.`);
      }
      if (isNonEmptyString(selector) && typeof value === 'string') {
        step = { ...base, type: 'fill', selector, value };
      }
      break;
    }
    case 'press': {
      const key = rawStep['key'];
      const selector = rawStep['selector'];
      if (!isNonEmptyString(key)) {
        errors.push(`${path}.key es obligatorio y debe ser texto no vacío.`);
      }
      if (selector !== undefined && !isNonEmptyString(selector)) {
        errors.push(`${path}.selector debe ser texto no vacío si se indica.`);
      }
      if (isNonEmptyString(key) && (selector === undefined || isNonEmptyString(selector))) {
        step = {
          ...base,
          type: 'press',
          key,
          ...(isNonEmptyString(selector) ? { selector } : {}),
        };
      }
      break;
    }
    case 'waitFor': {
      const selector = rawStep['selector'];
      const timeoutMs = rawStep['timeoutMs'];
      const state = rawStep['state'];

      if (selector !== undefined && !isNonEmptyString(selector)) {
        errors.push(`${path}.selector debe ser texto no vacío si se indica.`);
      }
      if (
        timeoutMs !== undefined &&
        (typeof timeoutMs !== 'number' || !Number.isFinite(timeoutMs) || timeoutMs <= 0)
      ) {
        errors.push(`${path}.timeoutMs debe ser un número positivo si se indica.`);
      }
      if (state !== undefined && (typeof state !== 'string' || !VALID_WAIT_STATES.has(state))) {
        errors.push(`${path}.state debe ser uno de: 'attached', 'detached', 'visible' o 'hidden'.`);
      }
      if (selector === undefined && timeoutMs === undefined) {
        errors.push(`${path} requiere indicar 'selector' o 'timeoutMs'.`);
      }

      if (errors.length === initialErrorCount) {
        step = {
          ...base,
          type: 'waitFor',
          ...(isNonEmptyString(selector) ? { selector } : {}),
          ...(typeof timeoutMs === 'number' ? { timeoutMs } : {}),
          ...(typeof state === 'string' && VALID_WAIT_STATES.has(state)
            ? { state: state as WaitForState }
            : {}),
        };
      }
      break;
    }
    case 'axeCheck': {
      const selector = rawStep['selector'];
      const tags = rawStep['tags'];

      if (selector !== undefined && !isNonEmptyString(selector)) {
        errors.push(`${path}.selector debe ser texto no vacío si se indica.`);
      }
      let validatedTags: string[] | undefined;
      if (tags !== undefined) {
        if (!Array.isArray(tags)) {
          errors.push(`${path}.tags debe ser una lista de textos no vacíos si se indica.`);
        } else {
          const collectedTags: string[] = [];
          let hasInvalidTag = false;
          for (let index = 0; index < tags.length; index += 1) {
            const tag = index in tags ? tags[index] : undefined;
            if (!isNonEmptyString(tag)) {
              hasInvalidTag = true;
              break;
            }
            collectedTags.push(tag);
          }
          if (hasInvalidTag) {
            errors.push(`${path}.tags debe ser una lista de textos no vacíos si se indica.`);
          } else {
            validatedTags = collectedTags;
          }
        }
      }

      if (errors.length === initialErrorCount) {
        step = {
          ...base,
          type: 'axeCheck',
          ...(isNonEmptyString(selector) ? { selector } : {}),
          ...(validatedTags !== undefined ? { tags: validatedTags } : {}),
        };
      }
      break;
    }
    default: {
      errors.push(
        `${path}.type '${type}' no es válido. Usa: navigate, click, fill, press, waitFor o axeCheck.`,
      );
      return null;
    }
  }

  return errors.length === initialErrorCount ? step : null;
};

const validateTestCase = (rawTest: unknown, path: string, errors: string[]): TestCase | null => {
  if (!isRecord(rawTest)) {
    errors.push(`${path} debe ser un objeto.`);
    return null;
  }

  const initialErrorCount = errors.length;

  const id = rawTest['id'];
  if (!isNonEmptyString(id)) {
    errors.push(`${path}.id es obligatorio y debe ser texto no vacío.`);
  }

  const name = rawTest['name'];
  if (!isNonEmptyString(name)) {
    errors.push(`${path}.name es obligatorio y debe ser texto no vacío.`);
  }

  const description = rawTest['description'];
  if (description !== undefined && typeof description !== 'string') {
    errors.push(`${path}.description debe ser texto si se indica.`);
  }

  const rawSteps = rawTest['steps'];
  const steps: TestStep[] = [];
  if (!Array.isArray(rawSteps) || rawSteps.length === 0) {
    errors.push(`${path}.steps debe incluir al menos un paso.`);
  } else {
    const seenStepIds = new Set<string>();
    for (let index = 0; index < rawSteps.length; index += 1) {
      const stepPath = `${path}.steps[${index}]`;
      if (!(index in rawSteps)) {
        errors.push(`${stepPath} debe ser un objeto.`);
        continue;
      }
      const rawStep = rawSteps[index];
      if (isRecord(rawStep) && isNonEmptyString(rawStep['id'])) {
        if (seenStepIds.has(rawStep['id'])) {
          errors.push(`${stepPath}.id '${rawStep['id']}' está duplicado dentro del test.`);
        } else {
          seenStepIds.add(rawStep['id']);
        }
      }
      const step = validateStep(rawStep, stepPath, errors);
      if (step !== null) {
        steps.push(step);
      }
    }
  }

  if (errors.length !== initialErrorCount || !isNonEmptyString(id) || !isNonEmptyString(name)) {
    return null;
  }

  return {
    id,
    name,
    ...(typeof description === 'string' ? { description } : {}),
    steps,
  };
};

export const validateTestPlan = (input: unknown): TestPlanValidationResult => {
  const errors: string[] = [];

  if (!isRecord(input)) {
    return {
      ok: false,
      errors: ['El plan de test debe ser un objeto JSON válido.'],
    };
  }

  if (input['schemaVersion'] !== 1) {
    errors.push('schemaVersion debe ser exactamente 1.');
  }

  const id = input['id'];
  if (!isNonEmptyString(id)) {
    errors.push('id es obligatorio y debe ser texto no vacío.');
  }

  const name = input['name'];
  if (!isNonEmptyString(name)) {
    errors.push('name es obligatorio y debe ser texto no vacío.');
  }

  const baseUrl = input['baseUrl'];
  if (!isNonEmptyString(baseUrl) || !isValidHttpUrl(baseUrl)) {
    errors.push('baseUrl es obligatorio y debe ser una URL http:// o https:// válida.');
  }

  const locale = input['locale'];
  if (locale !== undefined && (typeof locale !== 'string' || !VALID_LOCALES.has(locale))) {
    errors.push("locale debe ser 'es' o 'en' si se indica.");
  }

  const rawTests = input['tests'];
  const tests: TestCase[] = [];
  if (!Array.isArray(rawTests) || rawTests.length === 0) {
    errors.push('tests debe ser una lista con al menos un test.');
  } else {
    const seenTestIds = new Set<string>();
    for (let index = 0; index < rawTests.length; index += 1) {
      const testPath = `tests[${index}]`;
      if (!(index in rawTests)) {
        errors.push(`${testPath} debe ser un objeto.`);
        continue;
      }
      const rawTest = rawTests[index];
      if (isRecord(rawTest) && isNonEmptyString(rawTest['id'])) {
        if (seenTestIds.has(rawTest['id'])) {
          errors.push(`${testPath}.id '${rawTest['id']}' está duplicado en el plan.`);
        } else {
          seenTestIds.add(rawTest['id']);
        }
      }
      const testCase = validateTestCase(rawTest, testPath, errors);
      if (testCase !== null) {
        tests.push(testCase);
      }
    }
  }

  if (
    errors.length > 0 ||
    !isNonEmptyString(id) ||
    !isNonEmptyString(name) ||
    !isNonEmptyString(baseUrl)
  ) {
    return { ok: false, errors };
  }

  const plan: TestPlan = {
    schemaVersion: 1,
    id,
    name,
    baseUrl,
    ...(typeof locale === 'string' && VALID_LOCALES.has(locale)
      ? { locale: locale as AllymeLocale }
      : {}),
    tests,
  };

  return { ok: true, plan };
};
