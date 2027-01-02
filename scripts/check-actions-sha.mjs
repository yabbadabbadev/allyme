import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const USES_LINE_RE = /^\s*(?:-\s*)?uses:\s*(.+?)\s*$/;
const PINNED_ACTION_RE =
  /^(['"]?)([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*)@([0-9a-f]{40})\1\s+#\s+\S+/;

export function validateWorkflowContent(filename, content) {
  const errors = [];
  const lines = content.split(/\r?\n/);

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    const trimmed = line.trim();
    if (trimmed.startsWith('#')) {
      continue;
    }

    const match = USES_LINE_RE.exec(line);
    if (!match) {
      continue;
    }

    const value = match[1] ?? '';
    if (value.startsWith('./') || value.startsWith("'./") || value.startsWith('"./')) {
      continue;
    }

    if (!PINNED_ACTION_RE.test(value)) {
      errors.push(
        `${filename}:${index + 1}: action sin fijar a SHA de 40 caracteres con comentario de versión ("${value}"). Formato esperado: owner/repo@<sha-40-hex> # vX.Y.Z`,
      );
    }
  }

  return errors;
}

export function validateWorkflowsDir(workflowsDir) {
  if (!existsSync(workflowsDir)) {
    return [`No existe el directorio de workflows: ${workflowsDir}`];
  }

  const entries = readdirSync(workflowsDir)
    .filter((name) => name.endsWith('.yml') || name.endsWith('.yaml'))
    .toSorted();

  const errors = [];
  for (const name of entries) {
    const content = readFileSync(join(workflowsDir, name), 'utf8');
    errors.push(...validateWorkflowContent(name, content));
  }

  return errors;
}

const isDirectExecution =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  const workflowsDir = resolve(process.cwd(), '.github', 'workflows');
  const errors = validateWorkflowsDir(workflowsDir);
  if (errors.length > 0) {
    for (const error of errors) {
      console.error(error);
    }
    process.exit(1);
  }
  console.log('OK: todas las GitHub Actions están fijadas a SHA de 40 caracteres con versión.');
}
