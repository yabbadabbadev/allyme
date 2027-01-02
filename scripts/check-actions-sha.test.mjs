import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { validateWorkflowsDir } from './check-actions-sha.mjs';

const tempDirs = [];

const makeTempWorkflowsDir = (files) => {
  const dir = mkdtempSync(join(tmpdir(), 'allyme-actions-sha-test-'));
  tempDirs.push(dir);
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(dir, name), content, 'utf8');
  }
  return dir;
};

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop(), { recursive: true, force: true });
  }
});

describe('check-actions-sha', () => {
  it('acepta actions fijadas a un SHA de 40 caracteres con comentario de versión', () => {
    const dir = makeTempWorkflowsDir({
      'pr.yml': [
        'steps:',
        '  - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1',
        '  - name: Setup',
        '    uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0',
        '  - name: Local',
        '    uses: ./.github/actions/custom',
        '  # uses: actions/ignored@v4',
      ].join('\n'),
    });

    expect(validateWorkflowsDir(dir)).toEqual([]);
  });

  it('reporta tags mutables, SHAs cortos y falta de comentario de versión', () => {
    const dir = makeTempWorkflowsDir({
      'bad.yml': [
        'steps:',
        '  - uses: actions/checkout@v4',
        '  - uses: actions/setup-node@8fccf15 # v7.2.0',
        '  - uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9',
        '  - uses: "dependabot/fetch-metadata@25dd0e34f4fe68f24cc83900b1fe3fe149efef98" # v3.1.0',
      ].join('\n'),
    });

    const errors = validateWorkflowsDir(dir);
    expect(errors).toHaveLength(3);
    expect(errors[0]).toContain('bad.yml:2');
    expect(errors[1]).toContain('bad.yml:3');
    expect(errors[2]).toContain('bad.yml:4');
  });

  it('ignora archivos no YAML', () => {
    const dir = makeTempWorkflowsDir({
      'notes.md': 'uses: actions/checkout@v4\n',
    });

    expect(validateWorkflowsDir(dir)).toEqual([]);
  });
});
