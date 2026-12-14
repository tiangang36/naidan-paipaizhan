import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function parseTarget() {
  const arg = process.argv.find((a) => a.startsWith('--target='));
  const target = arg ? arg.split('=')[1] : 'web';
  if (target !== 'web' && target !== 'wx') {
    throw new Error(`Unsupported build target: ${target}`);
  }
  return target;
}

function copyDirRecursive(srcDir, destDir) {
  if (!fs.existsSync(srcDir)) return;
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function getDirSizeBytes(dir) {
  let total = 0;
  if (!fs.existsSync(dir)) return total;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      total += getDirSizeBytes(full);
    } else {
      total += fs.statSync(full).size;
    }
  }
  return total;
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function runBuild() {
  const target = parseTarget();
  const isWx = target === 'wx';
  const outDir = path.join(rootDir, 'dist', target);
  if (!isWx) {
    fs.rmSync(outDir, { recursive: true, force: true });
  }
  fs.mkdirSync(outDir, { recursive: true });
  const outfile = path.join(outDir, isWx ? 'game.js' : 'bundle.js');

  // Web 端保留可替换 2D 素材扫描；微信端已全面使用 3D 奶蛋与矢量 UI，跳过旧版 2D 小车 PNG 以大幅减小主包体积
  const spritesSrc = path.join(rootDir, 'assets', 'sprites');
  const spritesDest = path.join(outDir, 'assets', 'sprites');
  if (isWx && fs.existsSync(spritesDest)) {
    try {
      fs.rmSync(spritesDest, { recursive: true, force: true });
    } catch {
      // Ignore if locked
    }
  }
  const availableSprites = [];
  if (!isWx && fs.existsSync(spritesSrc)) {
    fs.mkdirSync(spritesDest, { recursive: true });
    for (const entry of fs.readdirSync(spritesSrc, { withFileTypes: true })) {
      if (entry.isFile() && /\.(png|jpg|jpeg|webp)$/i.test(entry.name)) {
        fs.copyFileSync(path.join(spritesSrc, entry.name), path.join(spritesDest, entry.name));
        availableSprites.push(entry.name.replace(/\.(png|jpg|jpeg|webp)$/i, ''));
      }
    }
  }
  const shareAssetsSrc = path.join(rootDir, 'assets', 'share');
  if (fs.existsSync(shareAssetsSrc)) {
    copyDirRecursive(shareAssetsSrc, path.join(outDir, 'assets', 'share'));
  }
  const uiAssetsSrc = path.join(rootDir, 'assets', 'ui');
  if (fs.existsSync(uiAssetsSrc)) {
    copyDirRecursive(uiAssetsSrc, path.join(outDir, 'assets', 'ui'));
  }

  await esbuild.build({
    entryPoints: [path.join(rootDir, 'src', 'main.ts')],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: isWx ? 'es2018' : 'es2020',
    outfile,
    sourcemap: !isWx,
    minify: isWx,
    define: {
      __PLATFORM__: JSON.stringify(target),
      __AVAILABLE_SPRITES__: JSON.stringify(availableSprites),
    },
  });

  if (isWx) {
    copyDirRecursive(path.join(rootDir, 'wx-template'), outDir);
  } else {
    fs.copyFileSync(
      path.join(rootDir, 'public', 'index.html'),
      path.join(outDir, 'index.html')
    );
    const eggPreviewHtml = path.join(rootDir, 'public', 'egg-preview.html');
    if (fs.existsSync(eggPreviewHtml)) {
      fs.copyFileSync(eggPreviewHtml, path.join(outDir, 'egg-preview.html'));
      await esbuild.build({
        entryPoints: [path.join(rootDir, 'src', 'preview', 'eggPreview.ts')],
        bundle: true,
        format: 'iife',
        platform: 'browser',
        target: 'es2020',
        outfile: path.join(outDir, 'egg-preview.js'),
        sourcemap: true,
      });
    }
  }

  const bundleSize = fs.statSync(outfile).size;
  const totalSize = getDirSizeBytes(outDir);
  const wxLimit = 4 * 1024 * 1024;
  console.log(`[build:${target}] Output: ${outDir}`);
  console.log(`[build:${target}] Entry bundle: ${formatBytes(bundleSize)}`);
  console.log(`[build:${target}] Total package: ${formatBytes(totalSize)}`);
  if (isWx) {
    const ratio = ((totalSize / wxLimit) * 100).toFixed(2);
    console.log(`[build:wx] WeChat 4MB subpackage budget usage: ${ratio}%`);
    if (totalSize > wxLimit) {
      throw new Error(`WeChat main package exceeded 4MB limit (${formatBytes(totalSize)})`);
    }
  }
}

runBuild().catch((err) => {
  console.error(err);
  process.exit(1);
});
