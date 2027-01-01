import { spawn } from 'node:child_process';
import type { Dirent } from 'node:fs';
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

export interface EnsureChromiumOptions {
  browsersDir: string;
  onProgress?: (pct: number, message: string) => void;
  installer?: () => Promise<void>;
}

export type EnsureChromiumResult =
  | { ok: true; executablePath: string }
  | { ok: false; userMessage: string };

interface ChromiumBinaries {
  primaryPath: string | null;
  headlessShellPath: string | null;
}

const MARKER_FILENAME = '.allyme-chromium-version';

const PRIMARY_EXECUTABLE_NAMES = new Set([
  'chrome.exe',
  'Google Chrome for Testing',
  'Chromium',
  'chrome',
]);

const HEADLESS_SHELL_EXECUTABLE_NAMES = new Set([
  'chrome-headless-shell.exe',
  'chrome-headless-shell',
]);

const NETWORK_ERROR_PATTERNS = [
  'enotfound',
  'econnrefused',
  'econnreset',
  'etimedout',
  'eai_again',
  'enetunreach',
  'err_internet_disconnected',
  'err_connection',
  'err_name_not_resolved',
  'fetch failed',
  'network',
  'offline',
  'sin conexión',
  'conexión',
  'timed out',
  'timeout',
];

const DISK_ERROR_PATTERNS = ['enospc', 'no space left'];

const PERMISSION_ERROR_PATTERNS = ['eacces', 'eperm', 'permission denied'];

const collectErrorText = (error: unknown): string => {
  if (typeof error === 'string') {
    return error.toLowerCase();
  }
  if (error instanceof Error) {
    const withCode = error as Error & { code?: unknown };
    const code = typeof withCode.code === 'string' ? withCode.code : '';
    return `${code} ${error.message}`.toLowerCase();
  }
  if (typeof error === 'object' && error !== null) {
    const record = error as { code?: unknown; message?: unknown };
    const code = typeof record.code === 'string' ? record.code : '';
    const message = typeof record.message === 'string' ? record.message : '';
    return `${code} ${message}`.toLowerCase();
  }
  return '';
};

const toUserFriendlyErrorMessage = (error: unknown): string => {
  const details = collectErrorText(error);

  if (NETWORK_ERROR_PATTERNS.some((pattern) => details.includes(pattern))) {
    return 'No se pudo descargar el navegador Chromium porque no hay conexión a internet o el servidor no responde. Comprueba tu conexión y vuelve a intentarlo.';
  }

  if (DISK_ERROR_PATTERNS.some((pattern) => details.includes(pattern))) {
    return 'No hay espacio suficiente en disco para instalar el navegador Chromium. Libera espacio y vuelve a intentarlo.';
  }

  if (PERMISSION_ERROR_PATTERNS.some((pattern) => details.includes(pattern))) {
    return 'No se tienen permisos para guardar el navegador Chromium en la carpeta de datos de la aplicación. Revisa los permisos y vuelve a intentarlo.';
  }

  return 'No se pudo completar la instalación del navegador Chromium. Puedes volver a intentarlo en unos segundos.';
};

const resolvePlaywrightPackage = (): { cliPath: string; version: string } => {
  const require = createRequire(import.meta.url);
  const playwrightPackageJson = require.resolve('playwright/package.json');
  const packageMetadata = require(playwrightPackageJson) as { version?: unknown };
  const version = typeof packageMetadata.version === 'string' ? packageMetadata.version : 'unknown';
  return {
    cliPath: join(dirname(playwrightPackageJson), 'cli.js'),
    version,
  };
};

const readMarkerVersion = async (browsersDir: string): Promise<string | null> => {
  try {
    const content = await readFile(join(browsersDir, MARKER_FILENAME), 'utf8');
    const trimmed = content.trim();
    return trimmed.length > 0 ? trimmed : null;
  } catch {
    return null;
  }
};

const writeMarkerVersion = async (browsersDir: string, version: string): Promise<void> => {
  await mkdir(browsersDir, { recursive: true });
  await writeFile(join(browsersDir, MARKER_FILENAME), `${version}\n`, 'utf8');
};

const findChromiumBinaries = async (rootDir: string): Promise<ChromiumBinaries> => {
  let primaryPath: string | null = null;
  let headlessShellPath: string | null = null;
  const queue: string[] = [rootDir];

  while (queue.length > 0) {
    const currentDir = queue.shift();
    if (!currentDir) {
      continue;
    }

    let entries: Dirent[];
    try {
      entries = await readdir(currentDir, { withFileTypes: true });
    } catch {
      continue;
    }

    entries.sort((left, right) => left.name.localeCompare(right.name));

    for (const entry of entries) {
      const fullPath = join(currentDir, entry.name);
      if (entry.isDirectory()) {
        queue.push(fullPath);
        continue;
      }

      if (!entry.isFile()) {
        continue;
      }

      if (primaryPath === null && PRIMARY_EXECUTABLE_NAMES.has(entry.name)) {
        const info = await stat(fullPath).catch(() => null);
        if (info?.isFile()) {
          primaryPath = fullPath;
        }
      }

      if (headlessShellPath === null && HEADLESS_SHELL_EXECUTABLE_NAMES.has(entry.name)) {
        const info = await stat(fullPath).catch(() => null);
        if (info?.isFile()) {
          headlessShellPath = fullPath;
        }
      }

      if (primaryPath !== null && headlessShellPath !== null) {
        return { primaryPath, headlessShellPath };
      }
    }
  }

  return { primaryPath, headlessShellPath };
};

const runDefaultInstaller = async (
  browsersDir: string,
  cliPath: string,
  onProgress?: (pct: number, message: string) => void,
): Promise<void> => {
  await mkdir(browsersDir, { recursive: true });

  await new Promise<void>((resolve, reject) => {
    const child = spawn(process.execPath, [cliPath, 'install', 'chromium'], {
      env: {
        ...process.env,
        PLAYWRIGHT_BROWSERS_PATH: browsersDir,
        ELECTRON_RUN_AS_NODE: '1',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });

    let lastPct = 10;
    let errorTail = '';

    const handleChunk = (chunk: Buffer): void => {
      const text = chunk.toString('utf8');
      const percentMatch = text.match(/(\d{1,3})%/);
      if (percentMatch && percentMatch[1]) {
        const parsed = Number.parseInt(percentMatch[1], 10);
        if (!Number.isNaN(parsed)) {
          const clamped = Math.min(95, Math.max(lastPct, parsed));
          if (clamped !== lastPct) {
            lastPct = clamped;
            onProgress?.(clamped, `Descargando navegador Chromium (${clamped}%)…`);
          }
        }
      }
      errorTail = `${errorTail}${text}`.slice(-2000);
    };

    child.stdout?.on('data', handleChunk);
    child.stderr?.on('data', handleChunk);

    child.once('error', (error) => {
      reject(error);
    });

    child.once('close', (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(new Error(errorTail || `El instalador finalizó con código ${String(code)}`));
    });
  });
};

export const ensureChromiumInstalled = async (
  options: EnsureChromiumOptions,
): Promise<EnsureChromiumResult> => {
  const { browsersDir, onProgress, installer } = options;
  const { cliPath, version: expectedVersion } = resolvePlaywrightPackage();

  onProgress?.(0, 'Comprobando navegador Chromium…');
  const existingMarker = await readMarkerVersion(browsersDir);
  const existingBinaries = await findChromiumBinaries(browsersDir);

  if (
    existingMarker === expectedVersion &&
    existingBinaries.primaryPath !== null &&
    existingBinaries.headlessShellPath !== null
  ) {
    onProgress?.(100, 'Navegador Chromium disponible.');
    return { ok: true, executablePath: existingBinaries.primaryPath };
  }

  onProgress?.(10, 'Descargando navegador Chromium por primera vez…');

  try {
    if (installer) {
      await installer();
    } else {
      await runDefaultInstaller(browsersDir, cliPath, onProgress);
    }
  } catch (error) {
    return {
      ok: false,
      userMessage: toUserFriendlyErrorMessage(error),
    };
  }

  const installedBinaries = await findChromiumBinaries(browsersDir);
  if (installedBinaries.primaryPath === null || installedBinaries.headlessShellPath === null) {
    return {
      ok: false,
      userMessage:
        'La descarga finalizó, pero no se encontraron todos los archivos necesarios de Chromium en la carpeta esperada. Vuelve a intentarlo.',
    };
  }

  await writeMarkerVersion(browsersDir, expectedVersion);
  onProgress?.(100, 'Navegador Chromium listo.');
  return { ok: true, executablePath: installedBinaries.primaryPath };
};
