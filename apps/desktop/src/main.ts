import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { ensureChromiumInstalled } from './chromiumProvisioner.ts';
import type { RunningLocalApiServer } from './localApiServer.ts';

app.setName('allyme');

const currentDir = dirname(fileURLToPath(import.meta.url));

let mainWindow: BrowserWindow | null = null;
let apiServer: RunningLocalApiServer | null = null;
let lastChromiumError: string | null = null;
let isBootstrapping = false;

interface AppDirectories {
  browsersDir: string;
  plansDir: string;
  defaultReportsDir: string;
  settingsFilePath: string;
  profileDir: string;
  discoveryFilePath: string;
  uiDistDir: string;
}

const getAppDirectories = (): AppDirectories => {
  const userDataDir = app.getPath('userData');
  const defaultReportsDir = join(app.getPath('documents'), 'allyme');
  const uiDistDir = app.isPackaged
    ? join(process.resourcesPath, 'ui-dist')
    : resolve(currentDir, '../../../packages/ui/dist');

  return {
    browsersDir: join(userDataDir, 'browsers'),
    plansDir: join(userDataDir, 'plans'),
    defaultReportsDir,
    settingsFilePath: join(userDataDir, 'settings.json'),
    profileDir: join(userDataDir, 'profile'),
    discoveryFilePath: join(userDataDir, 'mcp.json'),
    uiDistDir,
  };
};

const isSafeExternalUrl = (rawUrl: string): boolean => {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
};

const buildBootstrapHtml = (): string => `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>allyme</title>
    <style>
      body {
        margin: 0;
        min-height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
        background: #f8fafc;
        color: #0f172a;
        font-family: system-ui, -apple-system, sans-serif;
      }
      .card {
        width: min(460px, 90vw);
        background: #ffffff;
        border: 1px solid #cbd5e1;
        border-radius: 12px;
        padding: 28px;
        box-shadow: 0 8px 24px rgba(15, 23, 42, 0.08);
      }
      h1 {
        margin: 0 0 8px;
        font-size: 20px;
      }
      p {
        margin: 0 0 16px;
        font-size: 14px;
        line-height: 1.5;
        color: #475569;
      }
      progress {
        width: 100%;
        height: 12px;
      }
      .error {
        margin-top: 16px;
        padding: 12px;
        border-radius: 8px;
        background: #fef2f2;
        border: 1px solid #fecaca;
        color: #991b1b;
        font-size: 13px;
        line-height: 1.5;
      }
      button {
        margin-top: 14px;
        padding: 10px 16px;
        border: none;
        border-radius: 8px;
        background: #1d4ed8;
        color: #ffffff;
        font-size: 14px;
        font-weight: 600;
        cursor: pointer;
      }
      button:disabled {
        opacity: 0.6;
        cursor: wait;
      }
      [hidden] {
        display: none;
      }
    </style>
  </head>
  <body>
    <main class="card">
      <h1>Preparando allyme</h1>
      <p id="status-message">Comprobando navegador Chromium…</p>
      <progress id="progress-bar" max="100" value="0"></progress>
      <div id="error-box" class="error" role="alert" hidden></div>
      <button id="retry-btn" type="button" hidden>Reintentar descarga</button>
    </main>
    <script>
      const statusMessage = document.getElementById('status-message');
      const progressBar = document.getElementById('progress-bar');
      const errorBox = document.getElementById('error-box');
      const retryBtn = document.getElementById('retry-btn');

      const showError = (message) => {
        statusMessage.textContent = 'No se pudo preparar el navegador.';
        errorBox.textContent = message;
        errorBox.hidden = false;
        retryBtn.hidden = false;
        retryBtn.disabled = false;
      };

      const bridge = window.allymeDesktop;
      if (bridge) {
        bridge.onChromiumProgress((payload) => {
          errorBox.hidden = true;
          retryBtn.hidden = true;
          statusMessage.textContent = payload.message;
          progressBar.value = payload.pct;
        });

        bridge.onChromiumError((payload) => {
          showError(payload.message);
        });

        bridge.getStatus().then((status) => {
          if (status.chromiumError) {
            showError(status.chromiumError);
          }
        });

        retryBtn.addEventListener('click', async () => {
          retryBtn.disabled = true;
          errorBox.hidden = true;
          statusMessage.textContent = 'Reintentando descarga de Chromium…';
          progressBar.value = 5;
          const result = await bridge.retryChromiumInstall();
          if (!result.ok && result.userMessage) {
            showError(result.userMessage);
          }
        });
      }
    </script>
  </body>
</html>`;

const sendProgress = (pct: number, message: string): void => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('allyme:chromium-progress', { pct, message });
  }
};

const sendBootstrapError = (message: string): void => {
  lastChromiumError = message;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('allyme:chromium-error', { message });
  }
};

const bootstrapApp = async (): Promise<{ ok: boolean; userMessage?: string }> => {
  if (isBootstrapping) {
    return { ok: false, userMessage: 'La instalación de Chromium ya está en curso.' };
  }

  isBootstrapping = true;
  lastChromiumError = null;
  const dirs = getAppDirectories();
  process.env['PLAYWRIGHT_BROWSERS_PATH'] = dirs.browsersDir;

  try {
    const chromiumResult = await ensureChromiumInstalled({
      browsersDir: dirs.browsersDir,
      onProgress: sendProgress,
    });

    if (!chromiumResult.ok) {
      sendBootstrapError(chromiumResult.userMessage);
      return { ok: false, userMessage: chromiumResult.userMessage };
    }

    if (apiServer === null) {
      const { startLocalApiServer } = await import('./localApiServer.ts');
      apiServer = await startLocalApiServer({
        plansDir: dirs.plansDir,
        runsDir: dirs.defaultReportsDir,
        defaultReportsDir: dirs.defaultReportsDir,
        settingsFilePath: dirs.settingsFilePath,
        openPath: (targetPath) => shell.openPath(targetPath),
        profileDir: dirs.profileDir,
        uiDistDir: dirs.uiDistDir,
        mcp: {
          discoveryFilePath: dirs.discoveryFilePath,
        },
      });
    }

    if (mainWindow && !mainWindow.isDestroyed()) {
      await mainWindow.loadURL(apiServer.url);
    }

    return { ok: true };
  } catch (error) {
    const fallbackMessage =
      error instanceof Error
        ? 'No se pudo iniciar el servidor local de allyme. Cierra y vuelve a abrir la aplicación.'
        : 'Ocurrió un error inesperado al iniciar allyme.';
    sendBootstrapError(fallbackMessage);
    return { ok: false, userMessage: fallbackMessage };
  } finally {
    isBootstrapping = false;
  }
};

const createMainWindow = async (): Promise<BrowserWindow> => {
  const window = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    title: 'allyme',
    webPreferences: {
      preload: join(currentDir, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  window.on('closed', () => {
    if (mainWindow === window) {
      mainWindow = null;
    }
  });

  const bootstrapDataUrl = `data:text/html;charset=utf-8,${encodeURIComponent(buildBootstrapHtml())}`;
  await window.loadURL(bootstrapDataUrl);
  return window;
};

const registerIpcHandlers = (): void => {
  ipcMain.handle('allyme:get-status', () => ({
    appUrl: apiServer?.url ?? null,
    mcpUrl: apiServer?.mcpUrl ?? null,
    chromiumError: lastChromiumError,
  }));

  ipcMain.handle('allyme:retry-chromium', async () => bootstrapApp());

  ipcMain.handle('allyme:pick-reports-folder', async () => {
    const dialogOptions = {
      properties: ['openDirectory', 'createDirectory'] as Array<
        'openDirectory' | 'createDirectory'
      >,
    };
    const result = mainWindow
      ? await dialog.showOpenDialog(mainWindow, dialogOptions)
      : await dialog.showOpenDialog(dialogOptions);
    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }
    return result.filePaths[0] ?? null;
  });
};

const shutdownServer = async (): Promise<void> => {
  if (apiServer !== null) {
    const serverToClose = apiServer;
    apiServer = null;
    await serverToClose.close();
  }
};

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', (event) => {
  if (apiServer !== null) {
    event.preventDefault();
    void shutdownServer().finally(() => {
      app.quit();
    });
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    void createMainWindow().then(async (window) => {
      mainWindow = window;
      if (apiServer !== null) {
        await window.loadURL(apiServer.url);
        return;
      }
      const result = await bootstrapApp();
      if (!result.ok && result.userMessage) {
        sendBootstrapError(result.userMessage);
      }
    });
  }
});

void app.whenReady().then(async () => {
  registerIpcHandlers();
  mainWindow = await createMainWindow();
  const result = await bootstrapApp();
  if (!result.ok && result.userMessage) {
    sendBootstrapError(result.userMessage);
  }
});
