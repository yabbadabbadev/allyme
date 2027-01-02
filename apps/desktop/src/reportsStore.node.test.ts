import { mkdir, mkdtemp, readFile, rm, stat, symlink, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_RETENTION,
  RUN_MARKER_FILENAME,
  applyRetentionPolicy,
  cleanupAllReports,
  findLatestReportRunId,
  isManagedRunId,
  listManagedRunDirs,
  loadAppSettings,
  saveAppSettings,
  validateAppSettings,
  writeRunMarker,
} from './reportsStore.ts';

const tempDirs: string[] = [];

const createTempDir = async (): Promise<string> => {
  const dir = await mkdtemp(join(tmpdir(), 'allyme-reports-store-'));
  tempDirs.push(dir);
  return dir;
};

const pathExists = async (target: string): Promise<boolean> => {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
};

const createRunDir = async (
  reportsDir: string,
  runId: string,
  options: {
    marker?: 'artifact.html' | 'run-report.json' | '.allyme-run';
    mtimeMs?: number;
  } = {},
): Promise<string> => {
  const dirPath = join(reportsDir, runId);
  await mkdir(dirPath, { recursive: true });
  if (options.marker === '.allyme-run') {
    await writeRunMarker(dirPath, runId);
  } else if (options.marker) {
    await writeFile(join(dirPath, options.marker), 'ok', 'utf8');
  }
  if (options.mtimeMs !== undefined) {
    const timestamp = new Date(options.mtimeMs);
    await utimes(dirPath, timestamp, timestamp);
  }
  return dirPath;
};

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

describe('reportsStore', () => {
  it('loads defaults when settings.json is missing or corrupt, and persists valid settings', async () => {
    const root = await createTempDir();
    const settingsFile = join(root, 'userData', 'settings.json');
    const defaultReportsDir = join(root, 'Documents', 'allyme');

    const initial = await loadAppSettings(settingsFile, defaultReportsDir);
    expect(initial).toEqual({
      reportsDir: defaultReportsDir,
      retention: DEFAULT_RETENTION,
    });

    await mkdir(join(root, 'userData'), { recursive: true });
    await writeFile(settingsFile, '{not valid json', 'utf8');
    const afterCorrupt = await loadAppSettings(settingsFile, defaultReportsDir);
    expect(afterCorrupt).toEqual({
      reportsDir: defaultReportsDir,
      retention: DEFAULT_RETENTION,
    });

    const customReportsDir = join(root, 'custom-reports');
    await saveAppSettings(settingsFile, {
      reportsDir: customReportsDir,
      retention: { maxRuns: 10, maxAgeDays: 7 },
    });

    const reloaded = await loadAppSettings(settingsFile, defaultReportsDir);
    expect(reloaded).toEqual({
      reportsDir: customReportsDir,
      retention: { maxRuns: 10, maxAgeDays: 7 },
    });

    const raw = JSON.parse(await readFile(settingsFile, 'utf8')) as { reportsDir: string };
    expect(raw.reportsDir).toBe(customReportsDir);
  });

  it('validates reportsDir and retention limits with Spanish error messages', () => {
    const root = process.platform === 'win32' ? 'C:\\allyme-reports' : '/tmp/allyme-reports';
    expect(
      validateAppSettings({
        reportsDir: root,
        retention: { maxRuns: 20, maxAgeDays: 14 },
      }),
    ).toEqual({
      ok: true,
      settings: {
        reportsDir: root,
        retention: { maxRuns: 20, maxAgeDays: 14 },
      },
    });

    const relativeRes = validateAppSettings({
      reportsDir: 'relative/path',
      retention: { maxRuns: 20, maxAgeDays: 14 },
    });
    expect(relativeRes.ok).toBe(false);

    const emptyRes = validateAppSettings({
      reportsDir: '   ',
      retention: { maxRuns: 20, maxAgeDays: 14 },
    });
    expect(emptyRes.ok).toBe(false);

    const outOfRangeRuns = validateAppSettings({
      reportsDir: root,
      retention: { maxRuns: 0, maxAgeDays: 14 },
    });
    expect(outOfRangeRuns.ok).toBe(false);

    const tooManyRuns = validateAppSettings({
      reportsDir: root,
      retention: { maxRuns: 501, maxAgeDays: 14 },
    });
    expect(tooManyRuns.ok).toBe(false);

    const nonIntegerDays = validateAppSettings({
      reportsDir: root,
      retention: { maxRuns: 20, maxAgeDays: 3.5 },
    });
    expect(nonIntegerDays.ok).toBe(false);

    const tooManyDays = validateAppSettings({
      reportsDir: root,
      retention: { maxRuns: 20, maxAgeDays: 366 },
    });
    expect(tooManyDays.ok).toBe(false);

    if (process.platform !== 'win32') {
      const windowsPathOnPosix = validateAppSettings({
        reportsDir: 'C:\\reports',
        retention: { maxRuns: 20, maxAgeDays: 14 },
      });
      expect(windowsPathOnPosix.ok).toBe(false);
    }
  });

  it('enforces exact run ID format, skips symlinks and ignores foreign directories', async () => {
    expect(isManagedRunId('run-1700000000000-abcdef12')).toBe(true);
    expect(isManagedRunId('run-backup')).toBe(false);
    expect(isManagedRunId('run-123-abc')).toBe(false);

    const root = await createTempDir();
    const reportsDir = join(root, 'reports');
    const externalDir = join(root, 'external-target');
    await mkdir(reportsDir, { recursive: true });
    await mkdir(externalDir, { recursive: true });
    await writeFile(join(externalDir, 'artifact.html'), 'external', 'utf8');

    const ownedWithHtml = await createRunDir(reportsDir, 'run-1700000000001-00000001', {
      marker: 'artifact.html',
    });
    const ownedWithReportJson = await createRunDir(reportsDir, 'run-1700000000002-00000002', {
      marker: 'run-report.json',
    });
    const ownedWithMarker = await createRunDir(reportsDir, 'run-1700000000003-00000003', {
      marker: RUN_MARKER_FILENAME,
    });
    const foreignPrefix = await createRunDir(reportsDir, 'run-backup', {
      marker: 'artifact.html',
    });
    const noMarker = await createRunDir(reportsDir, 'run-1700000000004-00000004');
    const looseFile = join(reportsDir, 'run-1700000000005-00000005');
    await writeFile(looseFile, 'not a dir', 'utf8');

    const symlinkPath = join(reportsDir, 'run-1700000000006-00000006');
    let symlinkCreated = false;
    try {
      await symlink(externalDir, symlinkPath, 'dir');
      symlinkCreated = true;
    } catch {
      symlinkCreated = false;
    }

    const listed = await listManagedRunDirs(reportsDir);
    expect(listed.map((item) => item.runId).toSorted()).toEqual([
      'run-1700000000001-00000001',
      'run-1700000000002-00000002',
      'run-1700000000003-00000003',
    ]);

    const cleanup = await cleanupAllReports(reportsDir, new Set());
    expect(cleanup.deletedRunIds.toSorted()).toEqual([
      'run-1700000000001-00000001',
      'run-1700000000002-00000002',
      'run-1700000000003-00000003',
    ]);
    expect(cleanup.keptActiveCount).toBe(0);

    expect(await pathExists(ownedWithHtml)).toBe(false);
    expect(await pathExists(ownedWithReportJson)).toBe(false);
    expect(await pathExists(ownedWithMarker)).toBe(false);
    expect(await pathExists(foreignPrefix)).toBe(true);
    expect(await pathExists(noMarker)).toBe(true);
    expect(await pathExists(looseFile)).toBe(true);
    expect(await pathExists(externalDir)).toBe(true);
    if (symlinkCreated) {
      expect(await pathExists(symlinkPath)).toBe(true);
    }
  });

  it('applies both maxRuns and maxAgeDays retention limits while preserving active runs', async () => {
    const root = await createTempDir();
    const reportsDir = join(root, 'reports');
    const nowMs = Date.parse('2027-01-15T12:00:00.000Z');
    const dayMs = 86_400_000;

    // 4 runs: r1 newest, r2 second newest, r3 third (over maxRuns=2), r4 old (15 days ago)
    await createRunDir(reportsDir, 'run-1700000000001-aaaa0001', {
      marker: 'artifact.html',
      mtimeMs: nowMs - 1 * dayMs,
    });
    await createRunDir(reportsDir, 'run-1700000000002-aaaa0002', {
      marker: 'artifact.html',
      mtimeMs: nowMs - 2 * dayMs,
    });
    await createRunDir(reportsDir, 'run-1700000000003-aaaa0003', {
      marker: 'artifact.html',
      mtimeMs: nowMs - 3 * dayMs,
    });
    await createRunDir(reportsDir, 'run-1700000000004-aaaa0004', {
      marker: 'artifact.html',
      mtimeMs: nowMs - 15 * dayMs,
    });
    // Old run that is currently active must be preserved
    await createRunDir(reportsDir, 'run-1700000000005-aaaa0005', {
      marker: RUN_MARKER_FILENAME,
      mtimeMs: nowMs - 30 * dayMs,
    });

    const result = await applyRetentionPolicy(
      reportsDir,
      { maxRuns: 2, maxAgeDays: 14 },
      new Set(['run-1700000000005-aaaa0005']),
      nowMs,
    );

    expect(result.deletedRunIds.toSorted()).toEqual([
      'run-1700000000003-aaaa0003',
      'run-1700000000004-aaaa0004',
    ]);
    expect(result.keptActiveCount).toBe(1);

    const remaining = await listManagedRunDirs(reportsDir);
    expect(remaining.map((item) => item.runId).toSorted()).toEqual([
      'run-1700000000001-aaaa0001',
      'run-1700000000002-aaaa0002',
      'run-1700000000005-aaaa0005',
    ]);
  });

  it('finds the latest managed run containing artifact.html and tolerates missing reportsDir', async () => {
    const root = await createTempDir();
    const missingDir = join(root, 'does-not-exist');

    expect(await listManagedRunDirs(missingDir)).toEqual([]);
    expect(await findLatestReportRunId(missingDir)).toBeNull();
    expect(await cleanupAllReports(missingDir, new Set())).toEqual({
      deletedRunIds: [],
      keptActiveCount: 0,
    });
    expect(await applyRetentionPolicy(missingDir, DEFAULT_RETENTION, new Set())).toEqual({
      deletedRunIds: [],
      keptActiveCount: 0,
    });

    const reportsDir = join(root, 'reports');
    const nowMs = Date.parse('2027-01-15T12:00:00.000Z');
    await createRunDir(reportsDir, 'run-1700000000001-bbbb0001', {
      marker: 'artifact.html',
      mtimeMs: nowMs - 10_000,
    });
    await createRunDir(reportsDir, 'run-1700000000002-bbbb0002', {
      marker: RUN_MARKER_FILENAME,
      mtimeMs: nowMs,
    });

    expect(await findLatestReportRunId(reportsDir)).toBe('run-1700000000001-bbbb0001');
  });
});
