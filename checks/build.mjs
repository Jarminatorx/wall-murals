// Builds the guided-test panel and the Wall Murals Test Scenes compendium.
//   npm run checks                compile checks/scenes into packs/check-scenes (close Foundry first: it locks the pack)
//   npm run checks -- --if-stale  compile only when checks/scenes changed since the last time
//   npm run checks -- --scenes    first build the scenes from their macro in a test Foundry, and copy the panel from foundry-test
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCENES, compileScenes } from './compile.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CLI = join(ROOT, 'node_modules', 'foundry-test', 'cli', 'foundry-test.js');
const MACROS = ['test/scenes/murals-check-macro.js'];
const PACKS = join(ROOT, 'packs');
const PACK = join(PACKS, 'check-scenes');

const foundryTest = (...args) => execFileSync(process.execPath, [CLI, ...args], { cwd: ROOT, stdio: 'inherit' });

const packIsCurrent = () => existsSync(PACK) && readdirSync(SCENES).every((f) => statSync(join(SCENES, f)).mtimeMs < statSync(PACK).mtimeMs);

if (process.argv.includes('--scenes')) {
  // The panel first: Foundry refuses a module whose manifest names a missing file.
  foundryTest('panel', '--out', 'checks/panel');
  foundryTest('export', ...MACROS, '--out', 'checks/scenes');
}

if (process.argv.includes('--if-stale') && packIsCurrent()) process.exit();

// Compiled into a fresh directory and swapped in: the compiler opens its destination to clear it, and a pack that a
// Foundry session left mid-write makes that fail.
const staging = join(PACKS, '.staging');
rmSync(staging, { recursive: true, force: true });
mkdirSync(staging, { recursive: true });
await compileScenes(join(staging, 'check-scenes'), { log: true });
rmSync(PACK, { recursive: true, force: true });
renameSync(join(staging, 'check-scenes'), PACK);
rmSync(staging, { recursive: true });
