import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createAdr,
  INDEX_END_MARKER,
  INDEX_FILENAME,
  INDEX_START_MARKER,
  slugifyTitle,
  syncAdrIndex,
  TEMPLATE_FILENAME,
  validateAdrRepository,
} from './adr.mjs';

const tempDirs = [];

const makeTempAdrDir = () => {
  const dir = mkdtempSync(join(tmpdir(), 'allyme-adr-test-'));
  tempDirs.push(dir);
  writeFileSync(
    join(dir, TEMPLATE_FILENAME),
    [
      '# ADR-NNNN: Título',
      '',
      '- **Estado:** Propuesta',
      '- **Fecha:** YYYY-MM-DD',
      '- **Alcance:** repo',
      '',
      '## Contexto',
      '',
      'Contexto.',
      '',
      '## Opciones evaluadas',
      '',
      '1. Opción A.',
      '',
      '## Decisión',
      '',
      'Elegimos A.',
      '',
      '## Consecuencias',
      '',
      '- Trade-off.',
      '',
    ].join('\n'),
    'utf8',
  );
  writeFileSync(
    join(dir, INDEX_FILENAME),
    `# ADRs\n\n${INDEX_START_MARKER}\n${INDEX_END_MARKER}\n`,
    'utf8',
  );
  return dir;
};

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('adr tooling', () => {
  it('validates the repository docs/adr directory', () => {
    const result = validateAdrRepository();
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.records.length).toBeGreaterThanOrEqual(4);
  });

  it('normalizes Spanish titles into ASCII kebab-case slugs', () => {
    expect(slugifyTitle('Decisión sobre autenticación & caché (v2)')).toBe(
      'decision-sobre-autenticacion-cache-v2',
    );
  });

  it('creates sequential ADRs and syncs README index', () => {
    const dir = makeTempAdrDir();
    const first = createAdr('Elegir motor de pruebas', {
      adrDir: dir,
      scope: 'packages/core',
      status: 'Aceptada',
      date: '2027-01-02',
    });
    const second = createAdr('Añadir caché local', {
      adrDir: dir,
      scope: 'apps/desktop',
      date: '2027-01-03',
    });

    expect(first.filename).toBe('0001-elegir-motor-de-pruebas.md');
    expect(second.filename).toBe('0002-anadir-cache-local.md');

    const validation = validateAdrRepository(dir);
    expect(validation.valid).toBe(true);

    const readme = readFileSync(join(dir, INDEX_FILENAME), 'utf8');
    expect(readme).toContain('[ADR-0001](0001-elegir-motor-de-pruebas.md)');
    expect(readme).toContain('[ADR-0002](0002-anadir-cache-local.md)');
  });

  it('reports numbering gaps, invalid status, broken references and stale index', () => {
    const dir = makeTempAdrDir();
    createAdr('Primera decisión', { adrDir: dir, status: 'Aceptada', date: '2027-01-01' });

    writeFileSync(
      join(dir, '0003-salto-y-errores.md'),
      [
        '# ADR-0003: Salto y errores',
        '',
        '- **Estado:** Superada por ADR-0003',
        '- **Fecha:** 2027-02-30',
        '- **Alcance:** ci',
        '',
        '## Contexto',
        '',
        'Depende de ADR-0099.',
        '',
        '## Decisión',
        '',
        'No aplicable.',
        '',
      ].join('\n'),
      'utf8',
    );

    const result = validateAdrRepository(dir);
    expect(result.valid).toBe(false);
    expect(result.errors.some((msg) => msg.includes('no puede superarse a sí mismo'))).toBe(true);
    expect(result.errors.some((msg) => msg.includes('fecha inválida'))).toBe(true);
    expect(result.errors.some((msg) => msg.includes('Opciones evaluadas'))).toBe(true);
    expect(result.errors.some((msg) => msg.includes('Consecuencias'))).toBe(true);
    expect(result.errors.some((msg) => msg.includes('Numeración discontinua'))).toBe(true);
    expect(result.errors.some((msg) => msg.includes('ADR-0099'))).toBe(true);
    expect(result.errors.some((msg) => msg.includes('desincronizado'))).toBe(true);
  });

  it('reports duplicate ADR numbers and mismatched header IDs', () => {
    const dir = makeTempAdrDir();
    createAdr('Base', { adrDir: dir, status: 'Aceptada', date: '2027-01-01' });
    writeFileSync(
      join(dir, '0001-duplicado.md'),
      [
        '# ADR-0002: Encabezado distinto',
        '',
        '- **Estado:** Aceptada',
        '- **Fecha:** 2027-01-02',
        '- **Alcance:** repo',
        '',
        '## Contexto',
        'x',
        '## Opciones evaluadas',
        'x',
        '## Decisión',
        'x',
        '## Consecuencias',
        'x',
      ].join('\n'),
      'utf8',
    );

    const result = validateAdrRepository(dir);
    expect(result.valid).toBe(false);
    expect(result.errors.some((msg) => msg.includes('duplicado'))).toBe(true);
    expect(result.errors.some((msg) => msg.includes('no coincide con el archivo'))).toBe(true);
  });

  it('accepts valid superseded references and re-syncs index', () => {
    const dir = makeTempAdrDir();
    createAdr('Decisión inicial', {
      adrDir: dir,
      status: 'Superada por ADR-0002',
      date: '2027-01-01',
    });
    createAdr('Decisión nueva', { adrDir: dir, status: 'Aceptada', date: '2027-01-02' });
    syncAdrIndex(dir);

    const result = validateAdrRepository(dir);
    expect(result.valid).toBe(true);
  });
});
