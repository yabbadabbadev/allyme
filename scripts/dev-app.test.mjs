import { describe, expect, it } from 'vitest';
import {
  getDiscoveryFilePath,
  isAllymeProcessCommand,
  parseArgs,
  parseMcpDiscovery,
  parseProcessListOutput,
  parseWindowsProcessJson,
} from './dev-app.mjs';

describe('dev-app helpers', () => {
  describe('getDiscoveryFilePath', () => {
    it('resuelve la ruta de mcp.json en macOS', () => {
      const path = getDiscoveryFilePath('darwin', {}, '/Users/example');
      expect(path).toBe('/Users/example/Library/Application Support/allyme/mcp.json');
    });

    it('resuelve la ruta de mcp.json en Windows usando APPDATA', () => {
      const path = getDiscoveryFilePath(
        'win32',
        { APPDATA: 'C:\\Users\\example\\AppData\\Roaming' },
        'C:\\Users\\example',
      );
      expect(path).toContain('allyme');
      expect(path).toContain('mcp.json');
      expect(path).toContain('AppData');
    });

    it('resuelve la ruta de mcp.json en Linux respetando XDG_CONFIG_HOME', () => {
      expect(getDiscoveryFilePath('linux', { XDG_CONFIG_HOME: '/tmp/xdg' }, '/home/example')).toBe(
        '/tmp/xdg/allyme/mcp.json',
      );
      expect(getDiscoveryFilePath('linux', {}, '/home/example')).toBe(
        '/home/example/.config/allyme/mcp.json',
      );
    });
  });

  describe('parseMcpDiscovery', () => {
    it('parsea un mcp.json válido', () => {
      const parsed = parseMcpDiscovery(
        JSON.stringify({ url: 'http://127.0.0.1:4173/mcp', port: 4173, pid: 12345 }),
      );
      expect(parsed).toEqual({
        url: 'http://127.0.0.1:4173/mcp',
        port: 4173,
        pid: 12345,
      });
    });

    it('devuelve null ante JSON inválido o campos incompletos', () => {
      expect(parseMcpDiscovery('{')).toBeNull();
      expect(parseMcpDiscovery(JSON.stringify({ url: 'http://127.0.0.1:4173/mcp' }))).toBeNull();
      expect(
        parseMcpDiscovery(JSON.stringify({ url: 'http://127.0.0.1:4173/mcp', port: 4173, pid: 0 })),
      ).toBeNull();
    });
  });

  describe('isAllymeProcessCommand', () => {
    it('identifica procesos reales de allyme Electron en macOS, Linux y Windows', () => {
      expect(
        isAllymeProcessCommand(
          '/Users/example/allyme/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron .',
        ),
      ).toBe(true);
      expect(
        isAllymeProcessCommand('node /Users/example/allyme/node_modules/.bin/electron .'),
      ).toBe(true);
      expect(
        isAllymeProcessCommand(
          'Electron Helper --user-data-dir=/Users/example/Library/Application Support/allyme',
        ),
      ).toBe(true);
      expect(
        isAllymeProcessCommand(
          '"C:\\Users\\example\\allyme\\node_modules\\electron\\dist\\electron.exe" .',
        ),
      ).toBe(true);
      expect(
        isAllymeProcessCommand(
          '"C:\\Program Files\\allyme\\allyme.exe" --app-path=C:\\example\\apps\\desktop',
        ),
      ).toBe(true);
    });

    it('NO confunde Orca, HyperFrames, agentes ni otros servidores node con allyme', () => {
      expect(
        isAllymeProcessCommand(
          '/Applications/Orca.app/Contents/Frameworks/Electron Framework.framework/Helpers/chrome_crashpad_handler --database=/Users/example/Library/Application Support/orca/Crashpad',
        ),
      ).toBe(false);
      expect(
        isAllymeProcessCommand(
          '/Applications/HyperFrames.app/Contents/Frameworks/Electron Framework.framework/Helpers/chrome_crashpad_handler',
        ),
      ).toBe(false);
      expect(isAllymeProcessCommand('node /Users/example/other-app/server.js')).toBe(false);
      expect(
        isAllymeProcessCommand(
          'agy --prompt-interactive ORCA_WORKTREE_ID=abc::/Users/example/orca/workspaces/allyme/feat-ui',
        ),
      ).toBe(false);
      expect(isAllymeProcessCommand('node /Users/example/allyme/scripts/dev-app.mjs stop')).toBe(
        false,
      );
      expect(
        isAllymeProcessCommand('gh event listen --resource https://github.com/org/allyme/pull/35'),
      ).toBe(false);
    });
  });

  describe('parseProcessListOutput', () => {
    it('extrae PID y comando de la salida de ps y excluye selfPid', () => {
      const output = [
        '  100 node /Users/example/other/server.js',
        '  200 /Users/example/allyme/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron .',
        '  300 node /Users/example/allyme/node_modules/.bin/electron .',
        '  400 node /Users/example/allyme/scripts/dev-app.mjs status',
      ].join('\n');

      expect(parseProcessListOutput(output, 300)).toEqual([
        {
          pid: 200,
          command:
            '/Users/example/allyme/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron .',
        },
      ]);
    });
  });

  describe('parseWindowsProcessJson', () => {
    it('parsea tanto un objeto único como un array JSON de Get-CimInstance', () => {
      const single = JSON.stringify({
        ProcessId: 500,
        CommandLine: 'C:\\repo\\allyme\\node_modules\\electron\\dist\\electron.exe .',
      });
      expect(parseWindowsProcessJson(single, 999)).toEqual([
        {
          pid: 500,
          command: 'C:\\repo\\allyme\\node_modules\\electron\\dist\\electron.exe .',
        },
      ]);

      const list = JSON.stringify([
        { ProcessId: 501, CommandLine: 'node server.js' },
        {
          ProcessId: 502,
          CommandLine: 'C:\\repo\\allyme\\node_modules\\electron\\dist\\electron.exe .',
        },
      ]);
      expect(parseWindowsProcessJson(list, 999)).toEqual([
        {
          pid: 502,
          command: 'C:\\repo\\allyme\\node_modules\\electron\\dist\\electron.exe .',
        },
      ]);
    });
  });

  describe('parseArgs', () => {
    it('acepta dev (por defecto), stop y status', () => {
      expect(parseArgs([])).toBe('dev');
      expect(parseArgs(['dev'])).toBe('dev');
      expect(parseArgs(['stop'])).toBe('stop');
      expect(parseArgs(['status'])).toBe('status');
    });

    it('lanza error ante un subcomando desconocido', () => {
      expect(() => parseArgs(['boom'])).toThrow(/uso/i);
    });
  });
});
