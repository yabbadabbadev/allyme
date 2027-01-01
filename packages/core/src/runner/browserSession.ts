import { mkdir } from 'node:fs/promises';
import type { SessionConfig } from '@allyme/contracts';
import { chromium } from 'playwright';
import type { Browser, BrowserContext, Page } from 'playwright';

const DEFAULT_VIEWPORT = { width: 1280, height: 720 };

export interface BrowserSession {
  context: BrowserContext;
  page: Page;
  close: () => Promise<void>;
}

export interface CreateBrowserSessionOptions {
  session: SessionConfig;
  videoDir: string;
  viewport?: { width: number; height: number };
}

export interface InteractiveSessionOptions {
  profileDir: string;
  startUrl?: string;
}

export interface InteractiveSession {
  close: () => Promise<void>;
}

export async function createBrowserSession(
  options: CreateBrowserSessionOptions,
): Promise<BrowserSession> {
  const viewport = options.viewport ?? DEFAULT_VIEWPORT;
  await mkdir(options.videoDir, { recursive: true });

  let browser: Browser | null = null;
  let context: BrowserContext;
  let page: Page;

  if (options.session.mode === 'persistent') {
    if (!options.session.profileDir) {
      throw new Error(
        'El modo de sesión persistente requiere especificar "profileDir" en SessionConfig.',
      );
    }
    await mkdir(options.session.profileDir, { recursive: true });
    context = await chromium.launchPersistentContext(options.session.profileDir, {
      headless: true,
      viewport,
      locale: options.session.locale,
      recordVideo: { dir: options.videoDir, size: viewport },
    });
    page = context.pages()[0] ?? (await context.newPage());
  } else {
    browser = await chromium.launch({ headless: true });
    context = await browser.newContext({
      viewport,
      locale: options.session.locale,
      recordVideo: { dir: options.videoDir, size: viewport },
    });
    page = await context.newPage();
  }

  let closePromise: Promise<void> | null = null;
  const close = (): Promise<void> => {
    if (closePromise !== null) {
      return closePromise;
    }
    closePromise = (async (): Promise<void> => {
      try {
        await context.close();
      } catch {
        // Ignorar si el contexto ya estaba cerrado tras una cancelación.
      }
      if (browser !== null) {
        try {
          await browser.close();
        } catch {
          // Ignorar si el navegador ya finalizó.
        }
      }
    })();
    return closePromise;
  };

  return { context, page, close };
}

export async function openInteractiveSession(
  options: InteractiveSessionOptions,
): Promise<InteractiveSession> {
  await mkdir(options.profileDir, { recursive: true });

  const context = await chromium.launchPersistentContext(options.profileDir, {
    headless: false,
    viewport: null,
  });

  const page = context.pages()[0] ?? (await context.newPage());
  if (options.startUrl) {
    await page.goto(options.startUrl);
  }

  let closePromise: Promise<void> | null = null;
  const close = (): Promise<void> => {
    if (closePromise !== null) {
      return closePromise;
    }
    closePromise = context.close().catch(() => {
      // Ignorar si el usuario ya cerró la ventana manualmente.
    });
    return closePromise;
  };

  return { close };
}
