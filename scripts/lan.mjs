import { spawn } from 'node:child_process';
import { log } from 'node:console';
import {
  cpSync,
  existsSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';

const project = 'demo-sunflower-connect';
const config = 'firebase.lan.json';
const data = '.firebase/lan-data';
const pending = '.firebase/lan-next';
const exporting = process.argv[2] === 'export';
const destination = exporting ? `.firebase/lan-backups/${Date.now()}` : pending;

function checkSnapshot(dir) {
  const metadata = JSON.parse(
    readFileSync(join(dir, 'firebase-export-metadata.json'), 'utf8'),
  );
  if (!metadata.auth?.path || !metadata.firestore?.metadata_file)
    throw new Error(`Incomplete LAN snapshot: ${dir}`);
  for (const file of ['accounts.json', 'config.json'])
    JSON.parse(readFileSync(join(dir, metadata.auth.path, file), 'utf8'));
  if (!existsSync(join(dir, metadata.firestore.metadata_file)))
    throw new Error(`Missing Firestore export in ${dir}`);
}

// Firebase writes the metadata last. Windows can deny the final directory
// rename even after both emulators have finished exporting.
function moveSnapshot(source, target) {
  try {
    renameSync(source, target);
  } catch (error) {
    if (error.code !== 'EPERM') throw error;
    cpSync(source, target, {
      recursive: true,
      errorOnExist: true,
      force: false,
    });
    checkSnapshot(target);
    rmSync(source, { recursive: true });
  }
}

function promoteExport() {
  if (!existsSync(pending)) return;
  checkSnapshot(pending);
  if (existsSync(data)) {
    checkSnapshot(data);
    rmSync(data, { recursive: true });
  }
  moveSnapshot(pending, data);
}

async function checkLanHub() {
  // The loopback and LAN suites share a project ID and CLI locator.
  const { emulators } = JSON.parse(readFileSync(config, 'utf8'));
  const origin = `http://127.0.0.1:${emulators.hub.port}`;
  const locator = join(tmpdir(), `hub-${project}.json`);
  const { origins } = JSON.parse(readFileSync(locator, 'utf8'));
  const response = await globalThis.fetch(`${origin}/emulators`);
  const running = await response.json();
  if (
    origins[0] !== origin ||
    running.auth?.port !== emulators.auth.port ||
    running.firestore?.port !== emulators.firestore.port
  )
    throw new Error('Firebase CLI is not connected to the LAN emulators.');
}

const flags = `--config ${config} --project ${project}`;
let command;
if (exporting) {
  await checkLanHub();
  command = `firebase emulators:export ${destination} ${flags} --non-interactive`;
} else {
  promoteExport();
  const restore = existsSync(data);
  if (restore) checkSnapshot(data);
  const script = restore
    ? 'npm run dev:lan:vite'
    : 'npm run firebase:verify && npm run dev:lan:vite';
  const imports = restore ? `--import=${data}` : '';
  command = `firebase emulators:exec ${flags} --only auth,firestore ${imports} --export-on-exit=${pending} "${script}"`;
}

const temporaryExports = () =>
  readdirSync('.').filter((name) => /^firebase-export-\d+\w+$/.test(name));
const existing = new Set(temporaryExports());
// Let the CLI handle Ctrl+C and wait for its export before exiting.
process.on('SIGINT', () => {});
const cli = spawn(command, { shell: true, stdio: 'inherit' });
const code = await new Promise((resolve, reject) => {
  cli.once('error', reject);
  cli.once('exit', resolve);
});

let recovered = false;
if (!existsSync(destination) && process.platform === 'win32') {
  const created = temporaryExports().filter((name) => !existing.has(name));
  if (created.length === 1) {
    checkSnapshot(created[0]);
    moveSnapshot(created[0], destination);
    recovered = true;
  }
}
if (existsSync(destination)) {
  if (exporting) checkSnapshot(destination);
  if (!exporting) promoteExport();
  log(`LAN snapshot saved: ${exporting ? destination : data}`);
} else if (code === 0) {
  throw new Error('LAN export missing. Check the emulator logs.');
}
process.exitCode = exporting && recovered ? 0 : (code ?? 1);
