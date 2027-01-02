import { contextBridge, ipcRenderer } from 'electron';
import type { IpcRendererEvent } from 'electron';

export interface ChromiumProgressPayload {
  pct: number;
  message: string;
}

export interface ChromiumErrorPayload {
  message: string;
}

export interface DesktopStatusPayload {
  appUrl: string | null;
  mcpUrl: string | null;
  chromiumError: string | null;
}

export interface AllymeDesktopBridge {
  getStatus: () => Promise<DesktopStatusPayload>;
  retryChromiumInstall: () => Promise<{ ok: boolean; userMessage?: string }>;
  pickReportsFolder: () => Promise<string | null>;
  onChromiumProgress: (callback: (payload: ChromiumProgressPayload) => void) => () => void;
  onChromiumError: (callback: (payload: ChromiumErrorPayload) => void) => () => void;
}

const desktopBridge: AllymeDesktopBridge = {
  getStatus: async (): Promise<DesktopStatusPayload> => {
    return (await ipcRenderer.invoke('allyme:get-status')) as DesktopStatusPayload;
  },
  retryChromiumInstall: async (): Promise<{ ok: boolean; userMessage?: string }> => {
    return (await ipcRenderer.invoke('allyme:retry-chromium')) as {
      ok: boolean;
      userMessage?: string;
    };
  },
  pickReportsFolder: async (): Promise<string | null> => {
    return (await ipcRenderer.invoke('allyme:pick-reports-folder')) as string | null;
  },
  onChromiumProgress: (callback: (payload: ChromiumProgressPayload) => void): (() => void) => {
    const listener = (_event: IpcRendererEvent, payload: ChromiumProgressPayload): void => {
      callback(payload);
    };
    ipcRenderer.on('allyme:chromium-progress', listener);
    return (): void => {
      ipcRenderer.removeListener('allyme:chromium-progress', listener);
    };
  },
  onChromiumError: (callback: (payload: ChromiumErrorPayload) => void): (() => void) => {
    const listener = (_event: IpcRendererEvent, payload: ChromiumErrorPayload): void => {
      callback(payload);
    };
    ipcRenderer.on('allyme:chromium-error', listener);
    return (): void => {
      ipcRenderer.removeListener('allyme:chromium-error', listener);
    };
  },
};

contextBridge.exposeInMainWorld('allymeDesktop', desktopBridge);
