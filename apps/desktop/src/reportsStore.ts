import { randomUUID } from 'node:crypto';
import {
  lstat,
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  unlink,
  writeFile,
} from 'node:fs/promises';
import { dirname, isAbsolute, join } from 'node:path';
import type { TestRunResult } from '@allyme/contracts';

export interface RetentionPolicy {
  maxRuns: number;
  maxAgeDays: number;
}

export interface AppSettings {
  reportsDir: string;
  retention: RetentionPolicy;
}

export type SettingsValidationResult =
  | { ok: true; settings: AppSettings }
  | { ok: false; errors: string[] };

export interface ManagedRunDir {
  runId: string;
  dirPath: string;
  mtimeMs: number;
}

export interface CleanupResult {
  deletedRunIds: string[];
  keptActiveCount: number;
}

export const DEFAULT_RETENTION: RetentionPolicy = {
  maxRuns: 20,
  maxAgeDays: 14,
};

export interface StoredRunReport {
  run: TestRunResult;
  baseUrl?: string;
}

export const RUN_MARKER_FILENAME = '.allyme-run';
export const RUN_REPORT_FILENAME = 'run-report.json';

const MIN_MAX_RUNS = 1;
const MAX_MAX_RUNS = 500;
const MIN_MAX_AGE_DAYS = 1;
const MAX_MAX_AGE_DAYS = 365;
const MS_PER_DAY = 86_400_000;
const MANAGED_RUN_ID_PATTERN = /^run-\d{13}-[0-9a-f]{8}$/;
const OWNERSHIP_MARKERS = ['artifact.html', RUN_REPORT_FILENAME, RUN_MARKER_FILENAME] as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isNodeErrorWithCode = (error: unknown, code: string): boolean =>
  typeof error === 'object' && error !== null && 'code' in error && error.code === code;

const isValidAbsolutePath = (candidate: string): boolean => isAbsolute(candidate);

const writeJsonFileAtomic = async (filePath: string, data: unknown): Promise<void> => {
  await mkdir(dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${randomUUID()}.tmp`;
  await writeFile(tempPath, JSON.stringify(data, null, 2), 'utf8');
  try {
    await rename(tempPath, filePath);
  } catch (error) {
    await unlink(tempPath).catch(() => undefined);
    throw error;
  }
};

const hasOwnershipMarker = async (dirPath: string): Promise<boolean> => {
  for (const marker of OWNERSHIP_MARKERS) {
    const markerPath = join(dirPath, marker);
    try {
      const info = await stat(markerPath);
      if (info.isFile()) {
        return true;
      }
    } catch {
      continue;
    }
  }
  return false;
};

const hasArtifactHtml = async (dirPath: string): Promise<boolean> => {
  try {
    const info = await stat(join(dirPath, 'artifact.html'));
    return info.isFile();
  } catch {
    return false;
  }
};

export const isManagedRunId = (entryName: string): boolean =>
  MANAGED_RUN_ID_PATTERN.test(entryName);

export const validateAppSettings = (raw: unknown): SettingsValidationResult => {
  if (!isRecord(raw)) {
    return {
      ok: false,
      errors: ['La configuración debe ser un objeto válido.'],
    };
  }

  const errors: string[] = [];
  const rawReportsDir = raw['reportsDir'];
  let reportsDir = '';
  if (typeof rawReportsDir !== 'string' || rawReportsDir.trim().length === 0) {
    errors.push('La carpeta de informes es obligatoria.');
  } else {
    reportsDir = rawReportsDir.trim();
    if (!isValidAbsolutePath(reportsDir)) {
      errors.push('La carpeta de informes debe ser una ruta absoluta.');
    }
  }

  const rawRetention = raw['retention'];
  let maxRuns = DEFAULT_RETENTION.maxRuns;
  let maxAgeDays = DEFAULT_RETENTION.maxAgeDays;

  if (!isRecord(rawRetention)) {
    errors.push('La política de retención debe ser un objeto válido.');
  } else {
    const rawMaxRuns = rawRetention['maxRuns'];
    if (
      typeof rawMaxRuns !== 'number' ||
      !Number.isInteger(rawMaxRuns) ||
      rawMaxRuns < MIN_MAX_RUNS ||
      rawMaxRuns > MAX_MAX_RUNS
    ) {
      errors.push(
        `El máximo de ejecuciones debe ser un número entero entre ${MIN_MAX_RUNS} y ${MAX_MAX_RUNS}.`,
      );
    } else {
      maxRuns = rawMaxRuns;
    }

    const rawMaxAgeDays = rawRetention['maxAgeDays'];
    if (
      typeof rawMaxAgeDays !== 'number' ||
      !Number.isInteger(rawMaxAgeDays) ||
      rawMaxAgeDays < MIN_MAX_AGE_DAYS ||
      rawMaxAgeDays > MAX_MAX_AGE_DAYS
    ) {
      errors.push(
        `Los días de retención deben ser un número entero entre ${MIN_MAX_AGE_DAYS} y ${MAX_MAX_AGE_DAYS}.`,
      );
    } else {
      maxAgeDays = rawMaxAgeDays;
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    settings: {
      reportsDir,
      retention: {
        maxRuns,
        maxAgeDays,
      },
    },
  };
};

export const loadAppSettings = async (
  settingsFilePath: string,
  defaultReportsDir: string,
): Promise<AppSettings> => {
  const defaults: AppSettings = {
    reportsDir: defaultReportsDir,
    retention: { ...DEFAULT_RETENTION },
  };

  let rawText: string;
  try {
    rawText = await readFile(settingsFilePath, 'utf8');
  } catch {
    return defaults;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return defaults;
  }

  const validation = validateAppSettings(parsed);
  return validation.ok ? validation.settings : defaults;
};

export const saveAppSettings = async (
  settingsFilePath: string,
  settings: AppSettings,
): Promise<void> => {
  await writeJsonFileAtomic(settingsFilePath, settings);
};

export const writeRunMarker = async (outputDir: string, runId: string): Promise<void> => {
  await mkdir(outputDir, { recursive: true });
  await writeJsonFileAtomic(join(outputDir, RUN_MARKER_FILENAME), {
    runId,
    createdAt: new Date().toISOString(),
  });
};

const isValidStoredTestCase = (value: unknown): boolean =>
  isRecord(value) &&
  typeof value['testId'] === 'string' &&
  typeof value['name'] === 'string' &&
  typeof value['status'] === 'string' &&
  Array.isArray(value['steps']);

const isValidStoredRun = (value: unknown): value is TestRunResult =>
  isRecord(value) &&
  typeof value['runId'] === 'string' &&
  typeof value['planId'] === 'string' &&
  typeof value['planName'] === 'string' &&
  typeof value['startedAt'] === 'string' &&
  Array.isArray(value['tests']) &&
  value['tests'].every((testCase) => isValidStoredTestCase(testCase));

export const writeRunReport = async (
  outputDir: string,
  data: { run: TestRunResult; report: unknown; baseUrl?: string },
): Promise<void> => {
  await writeJsonFileAtomic(join(outputDir, RUN_REPORT_FILENAME), data);
};

export const readRunReport = async (outputDir: string): Promise<StoredRunReport | null> => {
  let rawText: string;
  try {
    rawText = await readFile(join(outputDir, RUN_REPORT_FILENAME), 'utf8');
  } catch {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return null;
  }

  if (!isRecord(parsed) || !isValidStoredRun(parsed['run'])) {
    return null;
  }

  const rawBaseUrl = parsed['baseUrl'];
  const baseUrl =
    typeof rawBaseUrl === 'string' && rawBaseUrl.trim().length > 0 ? rawBaseUrl.trim() : undefined;

  return {
    run: parsed['run'],
    ...(baseUrl !== undefined ? { baseUrl } : {}),
  };
};

export const listManagedRunDirs = async (reportsDir: string): Promise<ManagedRunDir[]> => {
  let entries: string[];
  try {
    entries = await readdir(reportsDir);
  } catch (error) {
    if (isNodeErrorWithCode(error, 'ENOENT')) {
      return [];
    }
    throw error;
  }

  const managed: ManagedRunDir[] = [];
  for (const entry of entries) {
    if (!isManagedRunId(entry)) {
      continue;
    }
    const dirPath = join(reportsDir, entry);
    let info;
    try {
      info = await lstat(dirPath);
    } catch {
      continue;
    }

    if (info.isSymbolicLink() || !info.isDirectory()) {
      continue;
    }

    if (!(await hasOwnershipMarker(dirPath))) {
      continue;
    }

    managed.push({
      runId: entry,
      dirPath,
      mtimeMs: info.mtimeMs,
    });
  }

  return managed.toSorted((left, right) => {
    if (right.mtimeMs !== left.mtimeMs) {
      return right.mtimeMs - left.mtimeMs;
    }
    return right.runId.localeCompare(left.runId);
  });
};

export const applyRetentionPolicy = async (
  reportsDir: string,
  retention: RetentionPolicy,
  activeRunIds: ReadonlySet<string>,
  nowMs: number = Date.now(),
): Promise<CleanupResult> => {
  const managed = await listManagedRunDirs(reportsDir);
  const maxAgeMs = retention.maxAgeDays * MS_PER_DAY;
  const deletedRunIds: string[] = [];
  let keptActiveCount = 0;
  let keptNonActiveCount = 0;

  for (const entry of managed) {
    if (activeRunIds.has(entry.runId)) {
      keptActiveCount += 1;
      continue;
    }

    const withinCountLimit = keptNonActiveCount < retention.maxRuns;
    const withinAgeLimit = nowMs - entry.mtimeMs <= maxAgeMs;

    if (withinCountLimit && withinAgeLimit) {
      keptNonActiveCount += 1;
      continue;
    }

    await rm(entry.dirPath, { recursive: true, force: true });
    deletedRunIds.push(entry.runId);
  }

  return {
    deletedRunIds,
    keptActiveCount,
  };
};

export const cleanupAllReports = async (
  reportsDir: string,
  activeRunIds: ReadonlySet<string>,
): Promise<CleanupResult> => {
  const managed = await listManagedRunDirs(reportsDir);
  const deletedRunIds: string[] = [];
  let keptActiveCount = 0;

  for (const entry of managed) {
    if (activeRunIds.has(entry.runId)) {
      keptActiveCount += 1;
      continue;
    }

    await rm(entry.dirPath, { recursive: true, force: true });
    deletedRunIds.push(entry.runId);
  }

  return {
    deletedRunIds,
    keptActiveCount,
  };
};

export const findLatestReportRunId = async (reportsDir: string): Promise<string | null> => {
  const managed = await listManagedRunDirs(reportsDir);
  for (const entry of managed) {
    if (await hasArtifactHtml(entry.dirPath)) {
      return entry.runId;
    }
  }
  return null;
};
