import { describe, expect, it } from 'vitest';

import { validateTestPlan } from '@/index.js';
import type { TestPlan } from '@/index.js';

const createSparseArray = (): unknown[] => {
  const items: unknown[] = [];
  items.length = 1;
  return items;
};

const buildValidPlan = (): TestPlan => ({
  schemaVersion: 1,
  id: 'plan-home-a11y',
  name: 'Auditoría básica de inicio',
  baseUrl: 'https://example.com',
  locale: 'es',
  tests: [
    {
      id: 'test-contacto',
      name: 'Flujo de contacto accesible',
      description: 'Valida navegación, formulario y comprobación axe-core',
      steps: [
        {
          id: 'step-1',
          type: 'navigate',
          label: 'Ir a contacto',
          url: '/contacto',
          captureScreenshots: true,
        },
        {
          id: 'step-2',
          type: 'click',
          label: 'Abrir menú',
          selector: 'button[aria-label="Menú"]',
        },
        {
          id: 'step-3',
          type: 'fill',
          label: 'Rellenar correo',
          selector: 'input[name="email"]',
          value: 'usuario@example.com',
        },
        {
          id: 'step-4',
          type: 'press',
          label: 'Enviar con Enter',
          key: 'Enter',
          selector: 'input[name="email"]',
        },
        {
          id: 'step-5',
          type: 'waitFor',
          label: 'Esperar confirmación',
          selector: '[role="status"]',
          state: 'visible',
          timeoutMs: 3000,
        },
        {
          id: 'step-6',
          type: 'axeCheck',
          label: 'Comprobar WCAG 2.2 AA',
          tags: ['wcag2a', 'wcag2aa'],
          captureScreenshots: true,
        },
      ],
    },
  ],
});

describe('validateTestPlan', () => {
  it('accepts a valid plan with navigate, click, fill, press, waitFor and axeCheck steps', () => {
    const plan = buildValidPlan();

    const result = validateTestPlan(plan);

    expect(result).toEqual({ ok: true, plan });
  });

  it('accepts a navigate step with an absolute https URL and fill with empty string', () => {
    const plan = buildValidPlan();
    const firstTest = plan.tests[0];
    if (!firstTest) {
      throw new Error('Expected test fixture to exist');
    }
    firstTest.steps = [
      {
        id: 'step-nav-abs',
        type: 'navigate',
        label: 'Ir a página absoluta',
        url: 'https://example.com/ayuda',
      },
      {
        id: 'step-fill-empty',
        type: 'fill',
        label: 'Limpiar campo',
        selector: '#search',
        value: '',
      },
    ];

    const result = validateTestPlan(plan);

    expect(result).toEqual({ ok: true, plan });
  });

  it('rejects non-object inputs with a clear Spanish error', () => {
    const result = validateTestPlan(null);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.errors[0]).toMatch(/objeto/i);
    }
  });

  it('rejects a plan with an unsupported schemaVersion', () => {
    const invalid = { ...buildValidPlan(), schemaVersion: 2 };

    const result = validateTestPlan(invalid);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((error) => error.includes('schemaVersion'))).toBe(true);
    }
  });

  it('rejects a plan with missing or invalid baseUrl', () => {
    const invalidEmpty = { ...buildValidPlan(), baseUrl: '' };
    const invalidProtocol = { ...buildValidPlan(), baseUrl: 'ftp://example.com' };
    const invalidMalformed = { ...buildValidPlan(), baseUrl: 'no-es-una-url' };

    for (const candidate of [invalidEmpty, invalidProtocol, invalidMalformed]) {
      const result = validateTestPlan(candidate);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.errors.some((error) => error.includes('baseUrl'))).toBe(true);
      }
    }
  });

  it('rejects a plan with an empty tests array', () => {
    const invalid = { ...buildValidPlan(), tests: [] };

    const result = validateTestPlan(invalid);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((error) => error.includes('tests'))).toBe(true);
    }
  });

  it('rejects a plan with an unsupported locale', () => {
    const invalid = { ...buildValidPlan(), locale: 'fr' };

    const result = validateTestPlan(invalid);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((error) => error.includes('locale'))).toBe(true);
    }
  });

  it('rejects a test case with no steps', () => {
    const plan = buildValidPlan();
    const invalid = {
      ...plan,
      tests: [{ id: 'test-vacio', name: 'Vacío', steps: [] }],
    };

    const result = validateTestPlan(invalid);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((error) => error.includes('steps'))).toBe(true);
    }
  });

  it('rejects steps with an unknown type', () => {
    const invalid = {
      ...buildValidPlan(),
      tests: [
        {
          id: 'test-unknown',
          name: 'Paso desconocido',
          steps: [{ id: 'step-x', type: 'hover', label: 'Pasar ratón', selector: 'a' }],
        },
      ],
    };

    const result = validateTestPlan(invalid);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((error) => error.includes('hover'))).toBe(true);
    }
  });

  it('rejects navigate steps without a valid url', () => {
    const invalidMissing = {
      ...buildValidPlan(),
      tests: [
        {
          id: 'test-nav',
          name: 'Sin url',
          steps: [{ id: 'step-1', type: 'navigate', label: 'Ir' }],
        },
      ],
    };
    const invalidScheme = {
      ...buildValidPlan(),
      tests: [
        {
          id: 'test-nav',
          name: 'Esquema inseguro',
          steps: [{ id: 'step-1', type: 'navigate', label: 'Ir', url: 'javascript:alert(1)' }],
        },
      ],
    };

    for (const candidate of [invalidMissing, invalidScheme]) {
      const result = validateTestPlan(candidate);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.errors.some((error) => error.includes('url'))).toBe(true);
      }
    }
  });

  it('rejects click and fill steps without a selector', () => {
    const invalid = {
      ...buildValidPlan(),
      tests: [
        {
          id: 'test-selectors',
          name: 'Sin selector',
          steps: [
            { id: 'step-click', type: 'click', label: 'Pulsar botón' },
            { id: 'step-fill', type: 'fill', label: 'Escribir texto', value: 'hola' },
          ],
        },
      ],
    };

    const result = validateTestPlan(invalid);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.filter((error) => error.includes('selector')).length).toBe(2);
    }
  });

  it('rejects press step without key and waitFor step without selector or timeoutMs', () => {
    const invalid = {
      ...buildValidPlan(),
      tests: [
        {
          id: 'test-others',
          name: 'Campos faltantes',
          steps: [
            { id: 'step-press', type: 'press', label: 'Pulsar tecla' },
            { id: 'step-wait', type: 'waitFor', label: 'Esperar nada' },
          ],
        },
      ],
    };

    const result = validateTestPlan(invalid);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((error) => error.includes('key'))).toBe(true);
      expect(
        result.errors.some((error) => error.includes('selector') || error.includes('timeoutMs')),
      ).toBe(true);
    }
  });

  it('rejects duplicate test ids and duplicate step ids within a test', () => {
    const invalid = {
      ...buildValidPlan(),
      tests: [
        {
          id: 'dup-test',
          name: 'Primero',
          steps: [
            { id: 'dup-step', type: 'axeCheck', label: 'Uno' },
            { id: 'dup-step', type: 'axeCheck', label: 'Dos' },
          ],
        },
        {
          id: 'dup-test',
          name: 'Segundo',
          steps: [{ id: 'step-ok', type: 'axeCheck', label: 'Tres' }],
        },
      ],
    };

    const result = validateTestPlan(invalid);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((error) => error.includes('dup-step'))).toBe(true);
      expect(result.errors.some((error) => error.includes('dup-test'))).toBe(true);
    }
  });

  it('rejects protocol-relative and malformed relative navigate urls', () => {
    for (const badUrl of ['//', '///', '/\\', '//example.com/ruta', '/\\example.com']) {
      const invalid = {
        ...buildValidPlan(),
        tests: [
          {
            id: 'test-nav-bad',
            name: 'URL relativa inválida',
            steps: [{ id: 'step-1', type: 'navigate', label: 'Ir', url: badUrl }],
          },
        ],
      };

      const result = validateTestPlan(invalid);

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.errors.some((error) => error.includes('url'))).toBe(true);
      }
    }
  });

  it('rejects sparse arrays in tests, steps and axeCheck tags', () => {
    const sparseTests = {
      ...buildValidPlan(),
      tests: createSparseArray(),
    };

    const planWithSparseSteps = {
      ...buildValidPlan(),
      tests: [{ id: 'test-sparse-steps', name: 'Pasos dispersos', steps: createSparseArray() }],
    };

    const planWithSparseTags = {
      ...buildValidPlan(),
      tests: [
        {
          id: 'test-sparse-tags',
          name: 'Tags dispersos',
          steps: [{ id: 'step-axe', type: 'axeCheck', label: 'Axe', tags: createSparseArray() }],
        },
      ],
    };

    expect(validateTestPlan(sparseTests).ok).toBe(false);
    expect(validateTestPlan(planWithSparseSteps).ok).toBe(false);
    expect(validateTestPlan(planWithSparseTags).ok).toBe(false);
  });
});
