import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import type { TestPlan, TestPlanValidationResult } from '@allyme/contracts';
import { validateTestPlan } from '@allyme/contracts';

export interface PlanSummary {
  id: string;
  name: string;
  baseUrl: string;
  testCount: number;
}

const WINDOWS_RESERVED_CHARS = /[<>:"/\\|?*]/;

const hasControlChars = (value: string): boolean => {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
};

const isNodeErrorWithCode = (error: unknown, code: string): boolean =>
  typeof error === 'object' && error !== null && 'code' in error && error.code === code;

export const isSafeStorageId = (id: string): boolean => {
  const trimmed = id.trim();
  if (trimmed.length === 0 || trimmed !== id) {
    return false;
  }
  if (id === '.' || id === '..' || id.includes('..')) {
    return false;
  }
  if (WINDOWS_RESERVED_CHARS.test(id) || hasControlChars(id)) {
    return false;
  }
  if (id.endsWith('.') || id.endsWith(' ')) {
    return false;
  }
  return true;
};

export const resolveContainedPath = (baseDir: string, entryName: string): string | null => {
  if (!isSafeStorageId(entryName)) {
    return null;
  }
  const resolvedBase = resolve(baseDir);
  const resolvedTarget = resolve(resolvedBase, entryName);
  const rel = relative(resolvedBase, resolvedTarget);
  if (rel.length === 0 || rel.startsWith('..') || rel.includes(`..${sep}`)) {
    return null;
  }
  return resolvedTarget;
};

const getPlanFilePath = (plansDir: string, planId: string): string | null => {
  if (!isSafeStorageId(planId)) {
    return null;
  }
  return resolveContainedPath(plansDir, `${planId}.json`);
};

export const writeJsonFileAtomic = async (filePath: string, data: unknown): Promise<void> => {
  const tempPath = `${filePath}.${randomUUID()}.tmp`;
  await writeFile(tempPath, JSON.stringify(data, null, 2), 'utf8');
  try {
    await rename(tempPath, filePath);
  } catch (error) {
    await unlink(tempPath).catch(() => undefined);
    throw error;
  }
};

export const listPlans = async (plansDir: string): Promise<PlanSummary[]> => {
  let entries: string[];
  try {
    entries = await readdir(plansDir);
  } catch (error) {
    if (isNodeErrorWithCode(error, 'ENOENT')) {
      return [];
    }
    throw error;
  }

  const summaries: PlanSummary[] = [];
  for (const entry of entries) {
    if (!entry.endsWith('.json')) {
      continue;
    }
    const filePath = join(plansDir, entry);
    let rawText: string;
    try {
      rawText = await readFile(filePath, 'utf8');
    } catch {
      continue;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      continue;
    }

    const validation = validateTestPlan(parsed);
    if (!validation.ok) {
      continue;
    }

    summaries.push({
      id: validation.plan.id,
      name: validation.plan.name,
      baseUrl: validation.plan.baseUrl,
      testCount: validation.plan.tests.length,
    });
  }

  return summaries.toSorted((left, right) => left.id.localeCompare(right.id));
};

export const getPlan = async (plansDir: string, planId: string): Promise<TestPlan | null> => {
  const filePath = getPlanFilePath(plansDir, planId);
  if (filePath === null) {
    throw new Error(
      `El identificador de plan '${planId}' no es válido para almacenamiento seguro en disco.`,
    );
  }

  let rawText: string;
  try {
    rawText = await readFile(filePath, 'utf8');
  } catch (error) {
    if (isNodeErrorWithCode(error, 'ENOENT')) {
      return null;
    }
    throw error;
  }

  const parsed: unknown = JSON.parse(rawText);
  const validation = validateTestPlan(parsed);
  if (!validation.ok) {
    throw new Error(
      `El plan '${planId}' guardado en disco no es válido: ${validation.errors.join(' ')}`,
    );
  }

  return validation.plan;
};

export const savePlan = async (
  plansDir: string,
  rawPlan: unknown,
): Promise<TestPlanValidationResult> => {
  const validation = validateTestPlan(rawPlan);
  if (!validation.ok) {
    return validation;
  }

  const filePath = getPlanFilePath(plansDir, validation.plan.id);
  if (filePath === null) {
    return {
      ok: false,
      errors: [`id '${validation.plan.id}' contiene caracteres no permitidos o una ruta inválida.`],
    };
  }

  await mkdir(plansDir, { recursive: true });
  await writeJsonFileAtomic(filePath, validation.plan);
  return validation;
};
