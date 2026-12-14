import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const outDir = path.join(rootDir, 'dist', 'web');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.map': 'application/json; charset=utf-8',
};

function syncPublicFiles() {
  fs.mkdirSync(outDir, { recursive: true });
  fs.copyFileSync(
    path.join(rootDir, 'public', 'index.html'),
    path.join(outDir, 'index.html')
  );
  const eggPreviewHtml = path.join(rootDir, 'public', 'egg-preview.html');
  if (fs.existsSync(eggPreviewHtml)) {
    fs.copyFileSync(eggPreviewHtml, path.join(outDir, 'egg-preview.html'));
  }
  const spritesSrc = path.join(rootDir, 'assets', 'sprites');
  const spritesDest = path.join(outDir, 'assets', 'sprites');
  if (fs.existsSync(spritesSrc)) {
    fs.mkdirSync(spritesDest, { recursive: true });
    for (const entry of fs.readdirSync(spritesSrc, { withFileTypes: true })) {
      if (entry.isFile() && /\.(png|jpg|jpeg|webp)$/i.test(entry.name)) {
        fs.copyFileSync(path.join(spritesSrc, entry.name), path.join(spritesDest, entry.name));
      }
    }
  }
  const uiAssetsSrc = path.join(rootDir, 'assets', 'ui');
  const uiAssetsDest = path.join(outDir, 'assets', 'ui');
  if (fs.existsSync(uiAssetsSrc)) {
    fs.mkdirSync(uiAssetsDest, { recursive: true });
    for (const entry of fs.readdirSync(uiAssetsSrc, { withFileTypes: true })) {
      if (entry.isFile() && /\.(png|jpg|jpeg|webp)$/i.test(entry.name)) {
        fs.copyFileSync(path.join(uiAssetsSrc, entry.name), path.join(uiAssetsDest, entry.name));
      }
    }
  }
}

function listenWithFallback(server, startPort) {
  return new Promise((resolve, reject) => {
    let port = startPort;
    const tryListen = () => {
      server.once('error', (err) => {
        if (err && err.code === 'EADDRINUSE' && port < startPort + 20) {
          port += 1;
          tryListen();
        } else {
          reject(err);
        }
      });
      server.listen(port, '127.0.0.1', () => resolve(port));
    };
    tryListen();
  });
}

function getAvailableSprites() {
  const spritesSrc = path.join(rootDir, 'assets', 'sprites');
  const list = [];
  if (fs.existsSync(spritesSrc)) {
    for (const entry of fs.readdirSync(spritesSrc, { withFileTypes: true })) {
      if (entry.isFile() && /\.(png|jpg|jpeg|webp)$/i.test(entry.name)) {
        list.push(entry.name.replace(/\.(png|jpg|jpeg|webp)$/i, ''));
      }
    }
  }
  return list;
}

async function startDev() {
  syncPublicFiles();
  const availableSprites = getAvailableSprites();

  const ctx = await esbuild.context({
    entryPoints: [path.join(rootDir, 'src', 'main.ts')],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'es2020',
    outfile: path.join(outDir, 'bundle.js'),
    sourcemap: true,
    define: {
      __PLATFORM__: JSON.stringify('web'),
      __AVAILABLE_SPRITES__: JSON.stringify(availableSprites),
    },
  });

  const previewCtx = await esbuild.context({
    entryPoints: [path.join(rootDir, 'src', 'preview', 'eggPreview.ts')],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'es2020',
    outfile: path.join(outDir, 'egg-preview.js'),
    sourcemap: true,
  });

  await Promise.all([ctx.watch(), previewCtx.watch()]);

  fs.watch(path.join(rootDir, 'public'), () => {
    try {
      syncPublicFiles();
    } catch {
      // Ignore transient editor write lock
    }
  });

  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    let relPath = decodeURIComponent(reqUrl.pathname);
    if (relPath === '/') relPath = '/index.html';
    const filePath = path.join(outDir, relPath.replace(/^\/+/, ''));
    if (!filePath.startsWith(outDir)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    fs.readFile(filePath, (err, data) => {
      if (err) {
        res.writeHead(404);
        res.end('Not Found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-store',
      });
      res.end(data);
    });
  });

  const requestedPort = Number(process.env.PORT || 5173);
  const actualPort = await listenWithFallback(server, requestedPort);
  console.log(`[dev] Pet Car Sort dev server running at http://127.0.0.1:${actualPort}`);
  console.log(`[dev] Egg 3D preview running at http://127.0.0.1:${actualPort}/egg-preview.html`);

  const shutdown = async () => {
    await Promise.all([ctx.dispose(), previewCtx.dispose()]);
    server.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startDev().catch((err) => {
  console.error(err);
  process.exit(1);
});
