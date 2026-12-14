import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const tmpDir = path.join(rootDir, '.tmp');
const outFile = path.join(tmpDir, 'core.test.mjs');

async function runTests() {
  fs.mkdirSync(tmpDir, { recursive: true });
  try {
    await esbuild.build({
      entryPoints: [path.join(rootDir, 'tests', 'core.test.ts')],
      bundle: true,
      format: 'esm',
      platform: 'node',
      target: 'node20',
      outfile: outFile,
      sourcemap: 'inline',
      define: {
        __PLATFORM__: JSON.stringify('web'),
        __AVAILABLE_SPRITES__: JSON.stringify([]),
      },
    });

    const result = spawnSync(process.execPath, ['--test', outFile], {
      cwd: rootDir,
      stdio: 'inherit',
    });

    if (result.status !== 0) {
      process.exit(result.status ?? 1);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
