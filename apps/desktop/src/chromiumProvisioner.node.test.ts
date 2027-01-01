import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ensureChromiumInstalled } from './chromiumProvisioner.ts';

const require = createRequire(import.meta.url);
const installedPlaywrightVersion = (require('playwright/package.json') as { version: string })
  .version;

const MARKER_FILE = '.allyme-chromium-version';
const tempDirs: string[] = [];

const createTempDir = async (): Promise<string> => {
  const dir = await mkdtemp(join(tmpdir(), 'allyme-chromium-'));
  tempDirs.push(dir);
  return dir;
};

const createFakeExecutable = async (browsersDir: string, segments: string[]): Promise<string> => {
  const executablePath = join(browsersDir, ...segments);
  await mkdir(join(browsersDir, ...segments.slice(0, -1)), { recursive: true });
  await writeFile(executablePath, '#!/bin/sh\necho ok\n', { mode: 0o755 });
  return executablePath;
};

const writeVersionMarker = async (
  browsersDir: string,
  version: string = installedPlaywrightVersion,
): Promise<void> => {
  await mkdir(browsersDir, { recursive: true });
  await writeFile(join(browsersDir, MARKER_FILE), `${version}\n`, 'utf8');
};

const createWindowsBinaries = async (browsersDir: string): Promise<string> => {
  const primaryPath = await createFakeExecutable(browsersDir, [
    'chromium-1234',
    'chrome-win64',
    'chrome.exe',
  ]);
  await createFakeExecutable(browsersDir, [
    'chromium_headless_shell-1234',
    'chrome-headless-shell-win64',
    'chrome-headless-shell.exe',
  ]);
  return primaryPath;
};

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('ensureChromiumInstalled', () => {
  it('returns existing Chromium binaries without calling installer when marker matches', async () => {
    const browsersDir = await createTempDir();
    const expectedPath = await createWindowsBinaries(browsersDir);
    await writeVersionMarker(browsersDir);
    const installer = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    const progressEvents: Array<{ pct: number; message: string }> = [];

    const result = await ensureChromiumInstalled({
      browsersDir,
      installer,
      onProgress: (pct, message) => {
        progressEvents.push({ pct, message });
      },
    });

    expect(result).toEqual({ ok: true, executablePath: expectedPath });
    expect(installer).not.toHaveBeenCalled();
    expect(progressEvents.some((event) => event.pct === 100)).toBe(true);
  });

  it('reinstalls when version marker is missing even if binaries exist', async () => {
    const browsersDir = await createTempDir();
    const expectedPath = await createWindowsBinaries(browsersDir);
    const installer = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);

    const result = await ensureChromiumInstalled({
      browsersDir,
      installer,
    });

    expect(result).toEqual({ ok: true, executablePath: expectedPath });
    expect(installer).toHaveBeenCalledTimes(1);
    expect((await readFile(join(browsersDir, MARKER_FILE), 'utf8')).trim()).toBe(
      installedPlaywrightVersion,
    );
  });

  it('reinstalls when version marker does not match current Playwright version', async () => {
    const browsersDir = await createTempDir();
    const expectedPath = await createWindowsBinaries(browsersDir);
    await writeVersionMarker(browsersDir, '0.0.1');
    const installer = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);

    const result = await ensureChromiumInstalled({
      browsersDir,
      installer,
    });

    expect(result).toEqual({ ok: true, executablePath: expectedPath });
    expect(installer).toHaveBeenCalledTimes(1);
    expect((await readFile(join(browsersDir, MARKER_FILE), 'utf8')).trim()).toBe(
      installedPlaywrightVersion,
    );
  });

  it('reinstalls when headless shell binary is missing despite matching marker', async () => {
    const browsersDir = await createTempDir();
    const expectedPath = await createFakeExecutable(browsersDir, [
      'chromium-1234',
      'chrome-win64',
      'chrome.exe',
    ]);
    await writeVersionMarker(browsersDir);
    const installer = vi.fn<() => Promise<void>>().mockImplementation(async () => {
      await createFakeExecutable(browsersDir, [
        'chromium_headless_shell-1234',
        'chrome-headless-shell-win64',
        'chrome-headless-shell.exe',
      ]);
    });

    const result = await ensureChromiumInstalled({
      browsersDir,
      installer,
    });

    expect(result).toEqual({ ok: true, executablePath: expectedPath });
    expect(installer).toHaveBeenCalledTimes(1);
  });

  it('invokes installer, reports progress, and writes marker when Chromium is missing', async () => {
    const browsersDir = await createTempDir();
    const expectedPath = join(
      browsersDir,
      'chromium-1234',
      'chrome-mac-arm64',
      'Google Chrome for Testing.app',
      'Contents',
      'MacOS',
      'Google Chrome for Testing',
    );
    const progressEvents: Array<{ pct: number; message: string }> = [];

    const installer = vi.fn<() => Promise<void>>().mockImplementation(async () => {
      await createFakeExecutable(browsersDir, [
        'chromium-1234',
        'chrome-mac-arm64',
        'Google Chrome for Testing.app',
        'Contents',
        'MacOS',
        'Google Chrome for Testing',
      ]);
      await createFakeExecutable(browsersDir, [
        'chromium_headless_shell-1234',
        'chrome-headless-shell-mac-arm64',
        'chrome-headless-shell',
      ]);
    });

    const result = await ensureChromiumInstalled({
      browsersDir,
      installer,
      onProgress: (pct, message) => {
        progressEvents.push({ pct, message });
      },
    });

    expect(result).toEqual({ ok: true, executablePath: expectedPath });
    expect(installer).toHaveBeenCalledTimes(1);
    expect(progressEvents.length).toBeGreaterThanOrEqual(2);
    expect(progressEvents.at(-1)?.pct).toBe(100);
    expect((await readFile(join(browsersDir, MARKER_FILE), 'utf8')).trim()).toBe(
      installedPlaywrightVersion,
    );
  });

  it('returns clear Spanish userMessage without raw stack trace on network failure', async () => {
    const browsersDir = await createTempDir();
    const networkError = new Error(
      'getaddrinfo ENOTFOUND playwright.azureedge.net\n    at GetAddrInfoReqWrap.onlookup (node:dns:107:26)',
    );
    const installer = vi.fn<() => Promise<void>>().mockRejectedValue(networkError);

    const result = await ensureChromiumInstalled({
      browsersDir,
      installer,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.userMessage.toLowerCase()).toContain('conexión');
      expect(result.userMessage).not.toContain('ENOTFOUND');
      expect(result.userMessage).not.toContain('getaddrinfo');
      expect(result.userMessage).not.toContain('playwright.azureedge.net');
      expect(result.userMessage).not.toContain('node:dns');
      expect(result.userMessage).not.toMatch(/\bat\s+\w+/);
    }
  });

  it('returns clear Spanish userMessage on disk space failure without raw codes', async () => {
    const browsersDir = await createTempDir();
    const diskError = Object.assign(new Error('ENOSPC: no space left on device, write'), {
      code: 'ENOSPC',
    });
    const installer = vi.fn<() => Promise<void>>().mockRejectedValue(diskError);

    const result = await ensureChromiumInstalled({
      browsersDir,
      installer,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.userMessage.toLowerCase()).toContain('espacio');
      expect(result.userMessage).not.toContain('ENOSPC');
    }
  });

  it('returns clear error and allows retry when installer finishes without required binaries', async () => {
    const browsersDir = await createTempDir();
    const partialInstaller = vi.fn<() => Promise<void>>().mockImplementation(async () => {
      await createFakeExecutable(browsersDir, ['chromium-1234', 'chrome-linux', 'chrome']);
    });

    const firstAttempt = await ensureChromiumInstalled({
      browsersDir,
      installer: partialInstaller,
    });

    expect(firstAttempt.ok).toBe(false);
    if (!firstAttempt.ok) {
      expect(firstAttempt.userMessage.length).toBeGreaterThan(10);
    }

    const expectedPath = join(browsersDir, 'chromium-1234', 'chrome-linux', 'chrome');
    const retryInstaller = vi.fn<() => Promise<void>>().mockImplementation(async () => {
      await createFakeExecutable(browsersDir, [
        'chromium_headless_shell-1234',
        'chrome-headless-shell-linux64',
        'chrome-headless-shell',
      ]);
    });

    const secondAttempt = await ensureChromiumInstalled({
      browsersDir,
      installer: retryInstaller,
    });

    expect(secondAttempt).toEqual({ ok: true, executablePath: expectedPath });
    expect(retryInstaller).toHaveBeenCalledTimes(1);
    expect((await readFile(join(browsersDir, MARKER_FILE), 'utf8')).trim()).toBe(
      installedPlaywrightVersion,
    );
  });
});
