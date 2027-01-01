import { mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { IncomingMessage, Server as HttpServer, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { dirname } from 'node:path';
import type { SessionConfig } from '@allyme/contracts';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { writeJsonFileAtomic } from './planStore.js';
import type { RunnerAdapter } from './tools.js';
import { createRunState, registerMcpTools } from './tools.js';

// DEC-001: El servidor MCP se ejecuta en Node.js puro sin acoplarse a Electron.
export const DEFAULT_MCP_PORT = 4173;
const MCP_HOST = '127.0.0.1';
const MCP_PATH = '/mcp';

export interface StartMcpServerOptions {
  plansDir: string;
  runsDir: string;
  discoveryFilePath: string;
  preferredPort?: number;
  runner: RunnerAdapter;
  getSessionConfig: () => SessionConfig;
}

export interface RunningMcpServer {
  url: string;
  port: number;
  close: () => Promise<void>;
}

export interface DiscoveryRecord {
  url: string;
  port: number;
  pid: number;
}

const isAddressInUseError = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && 'code' in error && error.code === 'EADDRINUSE';

const listenOnPort = (server: HttpServer, port: number): Promise<number> =>
  new Promise<number>((resolve, reject) => {
    const onError = (error: Error): void => {
      server.removeListener('listening', onListening);
      reject(error);
    };
    const onListening = (): void => {
      server.removeListener('error', onError);
      const address = server.address();
      if (address === null || typeof address === 'string') {
        reject(new Error('No se pudo determinar el puerto del servidor MCP.'));
        return;
      }
      resolve((address as AddressInfo).port);
    };

    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, MCP_HOST);
  });

const listenWithFallback = async (server: HttpServer, preferredPort: number): Promise<number> => {
  try {
    return await listenOnPort(server, preferredPort);
  } catch (error) {
    if (preferredPort !== 0 && isAddressInUseError(error)) {
      return listenOnPort(server, 0);
    }
    throw error;
  }
};

const sendJsonError = (res: ServerResponse, statusCode: number, message: string): void => {
  if (res.headersSent) {
    res.end();
    return;
  }
  const body = JSON.stringify({ error: message });
  res.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
  });
  res.end(body);
};

const closeHttpServer = (server: HttpServer): Promise<void> =>
  new Promise<void>((resolve, reject) => {
    server.closeAllConnections();
    server.close((error) => {
      if (error) {
        reject(error);
      } else {
        resolve();
      }
    });
  });

export const startMcpServer = async (options: StartMcpServerOptions): Promise<RunningMcpServer> => {
  const { plansDir, runsDir, discoveryFilePath, runner, getSessionConfig } = options;
  const preferredPort = options.preferredPort ?? DEFAULT_MCP_PORT;
  const runState = createRunState();

  const handleRequest = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const requestUrl = new URL(req.url ?? '/', `http://${MCP_HOST}`);
    if (requestUrl.pathname !== MCP_PATH) {
      sendJsonError(res, 404, 'Ruta no encontrada.');
      return;
    }

    const mcpServer = new McpServer({ name: 'allyme', version: '0.1.0' });
    registerMcpTools(mcpServer, {
      plansDir,
      runsDir,
      runner,
      getSessionConfig,
      runState,
    });

    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });

    const cleanup = (): void => {
      void transport.close();
      void mcpServer.close();
    };
    res.once('close', cleanup);

    try {
      await mcpServer.connect(transport);
      await transport.handleRequest(req, res);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      sendJsonError(res, 500, `Error interno del servidor MCP: ${detail}`);
      cleanup();
    }
  };

  const httpServer = createServer((req, res) => {
    void handleRequest(req, res);
  });

  const port = await listenWithFallback(httpServer, preferredPort);
  const url = `http://${MCP_HOST}:${port}${MCP_PATH}`;

  const discoveryRecord: DiscoveryRecord = {
    url,
    port,
    pid: process.pid,
  };
  await mkdir(dirname(discoveryFilePath), { recursive: true });
  await writeJsonFileAtomic(discoveryFilePath, discoveryRecord);

  return {
    url,
    port,
    close: async (): Promise<void> => {
      for (const controller of runState.activeRuns.values()) {
        controller.abort();
      }
      runState.activeRuns.clear();
      await closeHttpServer(httpServer);
    },
  };
};
