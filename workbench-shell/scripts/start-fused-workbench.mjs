import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const shellDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = path.resolve(shellDir, '..');
const externalHome = path.join(repoRoot, 'dsh-external', '.dsh');
const externalProfile = path.join(externalHome, 'profiles', 'web');
const externalPort = process.env.DSH_PORT || '3097';
const replicaUrl = process.env.YCFS_WEB_URL || 'http://127.0.0.1:8000/';
const logPath = path.join(shellDir, 'data', 'fused-launch.log');
const tokenPath = path.join(externalHome, 'external-token.json');

function log(message) {
  try { mkdirSync(path.dirname(logPath), { recursive: true }); appendFileSync(logPath, `${new Date().toISOString()} ${message}\n`, 'utf8'); } catch {}
  console.log(message);
}
function saveToken(token) {
  mkdirSync(path.dirname(tokenPath), { recursive: true });
  writeFileSync(tokenPath, JSON.stringify({ token, port: externalPort, at: new Date().toISOString() }, null, 2), 'utf8');
}
function readToken() {
  try {
    const obj = JSON.parse(readFileSync(tokenPath, 'utf8').replace(/^\uFEFF/, ''));
    return obj && obj.token && String(obj.port) === String(externalPort) ? String(obj.token) : '';
  } catch { return ''; }
}
function portListening(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: '127.0.0.1', port: Number(port) });
    socket.setTimeout(800);
    socket.on('connect', () => { socket.destroy(); resolve(true); });
    socket.on('error', () => resolve(false));
    socket.on('timeout', () => { socket.destroy(); resolve(false); });
  });
}
function findElectron() {
  const candidates = [
    path.join(externalHome, 'electron', 'electron.exe'),
    path.join(process.env.USERPROFILE || '', '.dsh', 'electron', 'electron.exe'),
  ];
  return candidates.find(existsSync) || '';
}
function findNode() {
  const name = process.platform === 'win32' ? 'node.exe' : 'node';
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    const p = path.join(dir, name);
    if (existsSync(p)) return p;
  }
  return '';
}
function findDshCli() {
  const candidates = [
    process.env.DSH_CLI,
    path.join(process.env.APPDATA || '', 'npm', 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js'),
    path.join(process.env.LOCALAPPDATA || '', 'nvm', 'v22.22.3', 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js'),
    'C:/nvm4w/nodejs/node_modules/@deepseek-ai/dsh/lib/bin.js',
  ].filter(Boolean);
  return candidates.find(existsSync) || '';
}

const workspaceFile = path.join(externalHome, 'storages', 'workspace.json');
if (!existsSync(workspaceFile) || !existsSync(path.join(externalProfile, 'package.json'))) {
  throw new Error('External DSH is not initialized. Run scripts/start-external-dsh.ps1 once first.');
}
if (!existsSync(path.join(repoRoot, 'web', 'dist', 'index.html'))) {
  throw new Error('React production build is missing. Run npm run build in web/.');
}

const dshEnv = {
  ...process.env,
  DSH_HOME: externalHome,
  DSH_CUSTOMER_HOME: externalHome,
  DSH_PORT: externalPort,
  MAGPIE_GATEWAY_KEY: process.env.MAGPIE_GATEWAY_KEY || 'magpie',
};
const node = findNode();
const cli = findDshCli();
const electron = findElectron();
if (!electron) throw new Error('Electron runtime not found (dsh-external/.dsh/electron or user .dsh/electron).');

// Structural token capture without regex classes; no credential is embedded in this file.
function extractToken(line) {
  const text = String(line);
  if (!text.includes('http://127.0.0.1:' + externalPort)) return '';
  const marker = 'token=';
  const at = text.lastIndexOf(marker);
  if (at < 0) return '';
  const tail = text.slice(at + marker.length).trim();
  if (!tail) return '';
  return tail.split(/\s+/)[0].replace(/[",;]+$/, '');
}
let launched = false;

function updateScenario() {
  const file = path.join(shellDir, 'scenarios', 'ycfs.json');
  const scenario = JSON.parse(readFileSync(file, 'utf8'));
  scenario.panels = [
    { id: 'ycfs-web', title: 'YCFS replica web', sub: 'FastAPI + React / Magpie / PubMed', type: 'embed', url: replicaUrl, userAgent: 'chrome', allowPopups: false, embedToggle: true, failHint: 'Start the replica backend first: run start.ps1 in the repo root (127.0.0.1:8000).', offHint: 'Replica web detached. Click embed to restore it.', col: 1, row: 1, w: 4, h: 12 },
  ];
  writeFileSync(file, JSON.stringify(scenario, null, 2) + '\n', 'utf8');
}

function launchWorkbench(token, dshChild) {
  if (launched) return;
  launched = true;
  updateScenario();
  const env = {
    ...dshEnv,
    DSH_EXTERNAL_URL: `http://127.0.0.1:${externalPort}/?token=${token}`,
    DSH_EXTERNAL_TOKEN: token,
    DSH_KEEP_ENGINE: '0',
    YCFS_INITIAL_SCENE: 'ycfs',
    YCFS_WEB_URL: replicaUrl,
  };
  const shell = spawn(electron, [shellDir], { cwd: shellDir, env, windowsHide: false, stdio: 'inherit' });
  shell.on('exit', (code) => {
    log(`[workbench-exit] ${code}`);
    if (dshChild && dshChild.exitCode === null) dshChild.kill();
  });
  process.on('SIGINT', () => { try { shell.kill(); } catch {} if (dshChild) { try { dshChild.kill(); } catch {} } process.exit(0); });
  process.on('SIGTERM', () => { try { shell.kill(); } catch {} if (dshChild) { try { dshChild.kill(); } catch {} } process.exit(0); });
  log(`[fused] Electron workbench launched; scenario=ycfs; DSH port=${externalPort}`);
}

function spawnDsh() {
  if (!cli) throw new Error('Could not locate DSH CLI. Set DSH_CLI to the installed @deepseek-ai/dsh/lib/bin.js path.');
  const useElectronAsNode = !node;
  const args = [cli, '--profile', 'web', '--host', '127.0.0.1', '--port', externalPort, '--no-open'];
  const child = useElectronAsNode
    ? spawn(electron, args, { cwd: externalProfile, env: { ...dshEnv, ELECTRON_RUN_AS_NODE: '1' }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    : spawn(node, args, { cwd: externalProfile, env: dshEnv, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const onLine = (line) => {
    const token = extractToken(line);
    if (token) { saveToken(token); launchWorkbench(token, child); }
    log(String(line).trim().slice(0, 1600));
  };
  child.stdout.on('data', (chunk) => String(chunk).split(/\r?\n/).filter(Boolean).forEach(onLine));
  child.stderr.on('data', (chunk) => String(chunk).split(/\r?\n/).filter(Boolean).forEach((line) => log('[dsh:err] ' + line)));
  child.on('exit', (code) => log(`[dsh-exit] ${code}`));
  return child;
}

log(`[fused] DSH_HOME=${externalHome}`);
log(`[fused] DSH port=${externalPort}; replica=${replicaUrl}`);

if (await portListening(externalPort)) {
  const existing = readToken();
  if (!existing) {
    throw new Error(`Port ${externalPort} already serves a DSH without a stored token. Stop it, then rerun so this launcher owns the isolated instance.`);
  }
  log('[fused] reusing running isolated DSH with stored token');
  launchWorkbench(existing, null);
} else {
  spawnDsh();
}
