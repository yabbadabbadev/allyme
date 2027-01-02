import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const currentDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(currentDir, '..');
const desktopDir = join(repoRoot, 'apps', 'desktop');

const VALID_COMMANDS = new Set(['dev', 'stop', 'status']);

export const getDiscoveryFilePath = (
  platform = process.platform,
  env = process.env,
  home = homedir(),
) => {
  if (platform === 'darwin') {
    return join(home, 'Library', 'Application Support', 'allyme', 'mcp.json');
  }
  if (platform === 'win32') {
    const appData = env.APPDATA || join(home, 'AppData', 'Roaming');
    return join(appData, 'allyme', 'mcp.json');
  }
  const configHome = env.XDG_CONFIG_HOME || join(home, '.config');
  return join(configHome, 'allyme', 'mcp.json');
};

export const parseArgs = (argv) => {
  const command = argv[0] ?? 'dev';
  if (!VALID_COMMANDS.has(command)) {
    throw new Error(`Uso: node scripts/dev-app.mjs <dev|stop|status> (recibido: "${command}")`);
  }
  return command;
};

export const parseMcpDiscovery = (rawText) => {
  try {
    const parsed = JSON.parse(rawText);
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      Array.isArray(parsed) ||
      typeof parsed.url !== 'string' ||
      typeof parsed.port !== 'number' ||
      !Number.isInteger(parsed.port) ||
      parsed.port <= 0 ||
      typeof parsed.pid !== 'number' ||
      !Number.isInteger(parsed.pid) ||
      parsed.pid <= 0
    ) {
      return null;
    }
    return { url: parsed.url, port: parsed.port, pid: parsed.pid };
  } catch {
    return null;
  }
};

export const isAllymeProcessCommand = (command) => {
  if (typeof command !== 'string' || command.trim().length === 0) {
    return false;
  }
  const normalized = command.replaceAll('\\', '/').toLowerCase();

  // Never match unrelated scripts or Electron crashpad helpers from other apps.
  if (
    normalized.includes('scripts/dev-app.mjs') ||
    normalized.includes('chrome_crashpad_handler')
  ) {
    return false;
  }

  return (
    normalized.includes('/allyme/node_modules/electron/') ||
    normalized.includes('/allyme/node_modules/.bin/electron') ||
    normalized.includes('/application support/allyme') ||
    normalized.includes('/appdata/roaming/allyme') ||
    normalized.includes('/.config/allyme') ||
    (normalized.includes('/allyme.exe') && normalized.includes('apps/desktop')) ||
    (normalized.includes('allyme') &&
      normalized.includes('--app-path=') &&
      normalized.includes('apps/desktop'))
  );
};

export const parseProcessListOutput = (output, selfPid = process.pid) => {
  const results = [];
  for (const rawLine of output.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length === 0) {
      continue;
    }
    const match = /^(\d+)\s+(.+)$/.exec(line);
    if (!match) {
      continue;
    }
    const pid = Number(match[1]);
    const command = match[2];
    if (!Number.isInteger(pid) || pid <= 0 || pid === selfPid) {
      continue;
    }
    if (isAllymeProcessCommand(command)) {
      results.push({ pid, command });
    }
  }
  return results;
};

export const parseWindowsProcessJson = (rawJson, selfPid = process.pid) => {
  if (!rawJson || rawJson.trim().length === 0) {
    return [];
  }
  try {
    const parsed = JSON.parse(rawJson);
    const items = Array.isArray(parsed) ? parsed : [parsed];
    const results = [];
    for (const item of items) {
      if (typeof item !== 'object' || item === null) {
        continue;
      }
      const pid = Number(item.ProcessId);
      const command = typeof item.CommandLine === 'string' ? item.CommandLine : '';
      if (!Number.isInteger(pid) || pid <= 0 || pid === selfPid) {
        continue;
      }
      if (isAllymeProcessCommand(command)) {
        results.push({ pid, command });
      }
    }
    return results;
  } catch {
    return [];
  }
};

const readDiscoveryFile = (discoveryPath) => {
  if (!existsSync(discoveryPath)) {
    return null;
  }
  try {
    return parseMcpDiscovery(readFileSync(discoveryPath, 'utf8'));
  } catch {
    return null;
  }
};

const listAllymeProcesses = () => {
  try {
    if (process.platform === 'win32') {
      const output = execFileSync(
        'powershell.exe',
        [
          '-NoProfile',
          '-Command',
          'Get-CimInstance Win32_Process | Select-Object ProcessId,CommandLine | ConvertTo-Json -Compress',
        ],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
      );
      return parseWindowsProcessJson(output);
    }

    const output = execFileSync('ps', ['-ax', '-o', 'pid=,command='], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return parseProcessListOutput(output);
  } catch {
    return [];
  }
};

const isProcessAlive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

const getCommandForPid = (pid) => {
  try {
    if (process.platform === 'win32') {
      const output = execFileSync(
        'powershell.exe',
        [
          '-NoProfile',
          '-Command',
          `(Get-CimInstance Win32_Process -Filter "ProcessId = ${pid}").CommandLine`,
        ],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
      );
      return output.trim();
    }
    return execFileSync('ps', ['-p', String(pid), '-o', 'command='], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
};

const listListeningPortsForPids = (pids) => {
  if (pids.length === 0 || process.platform === 'win32') {
    return [];
  }
  try {
    const output = execFileSync(
      'lsof',
      ['-nP', '-a', '-p', pids.join(','), '-iTCP', '-sTCP:LISTEN'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    );
    return output
      .split(/\r?\n/)
      .slice(1)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
  } catch {
    return [];
  }
};

const waitMs = (ms) => new Promise((resolveWait) => setTimeout(resolveWait, ms));

const stopPid = async (pid) => {
  if (!isProcessAlive(pid)) {
    return false;
  }

  if (process.platform === 'win32') {
    try {
      execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
      return true;
    } catch {
      return !isProcessAlive(pid);
    }
  }

  try {
    process.kill(pid, 'SIGTERM');
  } catch {
    return !isProcessAlive(pid);
  }

  for (let i = 0; i < 10; i += 1) {
    if (!isProcessAlive(pid)) {
      return true;
    }
    await waitMs(100);
  }

  try {
    process.kill(pid, 'SIGKILL');
  } catch {
    // Process exited between check and SIGKILL.
  }
  return !isProcessAlive(pid);
};

const collectTargetPids = (discovery) => {
  const pids = new Set();
  if (discovery && isProcessAlive(discovery.pid)) {
    const cmd = getCommandForPid(discovery.pid);
    if (isAllymeProcessCommand(cmd)) {
      pids.add(discovery.pid);
    }
  }
  for (const proc of listAllymeProcesses()) {
    pids.add(proc.pid);
  }
  return [...pids];
};

const runStop = async () => {
  const discoveryPath = getDiscoveryFilePath();
  const discovery = readDiscoveryFile(discoveryPath);
  const targetPids = collectTargetPids(discovery);

  let stoppedCount = 0;
  for (const pid of targetPids) {
    const stopped = await stopPid(pid);
    if (stopped) {
      stoppedCount += 1;
      console.log(`Detenido proceso allyme (PID ${pid}).`);
    }
  }

  const remaining = listAllymeProcesses();
  if (remaining.length === 0 && existsSync(discoveryPath)) {
    rmSync(discoveryPath, { force: true });
    console.log(`Eliminado ${discoveryPath}.`);
  }

  if (stoppedCount === 0 && remaining.length === 0) {
    console.log('No había instancias de allyme en ejecución.');
  }
  if (remaining.length > 0) {
    console.error(`Quedaron procesos de allyme activos: ${remaining.map((p) => p.pid).join(', ')}`);
    process.exitCode = 1;
  }
};

const runStatus = () => {
  const discoveryPath = getDiscoveryFilePath();
  const discovery = readDiscoveryFile(discoveryPath);
  const processes = listAllymeProcesses();

  if (discovery) {
    const alive =
      isProcessAlive(discovery.pid) && isAllymeProcessCommand(getCommandForPid(discovery.pid));
    console.log(
      `mcp.json: ${discovery.url} (PID ${discovery.pid}, ${alive ? 'activo' : 'obsoleto'})`,
    );
  } else {
    console.log(`mcp.json: no encontrado (${discoveryPath})`);
  }

  if (processes.length === 0) {
    console.log('Procesos allyme: ninguno en ejecución.');
    return;
  }

  console.log(`Procesos allyme (${processes.length}):`);
  for (const proc of processes) {
    console.log(`  - PID ${proc.pid}: ${proc.command}`);
  }

  const ports = listListeningPortsForPids(processes.map((proc) => proc.pid));
  if (ports.length > 0) {
    console.log('Puertos TCP abiertos:');
    for (const line of ports) {
      console.log(`  ${line}`);
    }
  }
};

const runSpawn = (command, args, cwd) =>
  new Promise((resolveExit, rejectExit) => {
    const child = spawn(command, args, {
      cwd,
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
    const forward = (signal) => {
      if (!child.killed) {
        child.kill(signal);
      }
    };
    const onSigint = () => forward('SIGINT');
    const onSigterm = () => forward('SIGTERM');
    process.on('SIGINT', onSigint);
    process.on('SIGTERM', onSigterm);

    child.on('error', (error) => {
      process.off('SIGINT', onSigint);
      process.off('SIGTERM', onSigterm);
      rejectExit(error);
    });
    child.on('exit', (code, signal) => {
      process.off('SIGINT', onSigint);
      process.off('SIGTERM', onSigterm);
      resolveExit(signal ? 1 : (code ?? 0));
    });
  });

const runDev = async () => {
  await runStop();
  console.log('Compilando monorepo (contracts, core, mcp, ui, desktop)…');
  const buildCode = await runSpawn('npm', ['run', 'build'], repoRoot);
  if (buildCode !== 0) {
    process.exitCode = buildCode;
    return;
  }

  const electronBin = join(
    repoRoot,
    'node_modules',
    '.bin',
    process.platform === 'win32' ? 'electron.cmd' : 'electron',
  );
  console.log(`Abriendo allyme desde ${desktopDir}…`);
  const appCode = await runSpawn(electronBin, ['.'], desktopDir);
  process.exitCode = appCode;
};

const main = async () => {
  const command = parseArgs(process.argv.slice(2));
  if (command === 'stop') {
    await runStop();
    return;
  }
  if (command === 'status') {
    runStatus();
    return;
  }
  await runDev();
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
