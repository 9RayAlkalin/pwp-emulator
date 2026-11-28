import { defineConfig } from 'vite';
import { cp, readdir, readFile, writeFile } from 'node:fs/promises';
import { relative, resolve, sep } from 'node:path';
import { createReadStream } from 'node:fs';
import { chartPacks } from './server/packs';

async function updateAvatarIndex() {
  const directory = resolve('assets/avatars');
  const files = (await readdir(directory)).filter(file => /\.(png|jpe?g|webp)$/i.test(file)).sort();
  const data = JSON.stringify(files.map(file => ({ id: file.replace(/\.[^.]+$/, ''), name: file.replace(/\.[^.]+$/, ''), file })), null, 2) + '\n';
  const output = resolve(directory, 'index.json');
  if (await readFile(output, 'utf8').catch(() => '') !== data) await writeFile(output, data);
}

// Fengari's luaconf probes `process.env.FENGARICONF` while the module loads.
// Browsers have no `process`; patching that read lets luaconf take its own
// `typeof process === "undefined"` branch without defining a fake global.
const fengariBrowser = (code: string) => code.replaceAll('process.env.FENGARICONF', 'undefined');

const outputDirectory = (mode: string) => mode === 'native' ? 'dist-native' : 'dist';
const tauriHost = process.env.TAURI_DEV_HOST;

export default defineConfig(({ mode }) => ({
  base: './',
  publicDir: false,
  build: { outDir: outputDirectory(mode) },
  optimizeDeps: {
    entries: ['index.html'],
    include: ['@ffmpeg/ffmpeg'],
    esbuildOptions: {
      plugins: [{
        name: 'fengari-browser',
        setup(build: any) {
          build.onLoad({ filter: /fengari[\\/]src[\\/]luaconf\.js$/ }, async (args: any) => ({
            contents: fengariBrowser(await readFile(args.path, 'utf8')),
            loader: 'js',
          }));
        },
      }],
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    host: tauriHost,
    hmr: tauriHost ? { host: tauriHost } : undefined,
    allowedHosts: ['pwp.arkra.cc.cd'],
    watch: { ignored: ['**/verification-edge-profile/**'] },
  },
  plugins: [{
    name: 'fengari-browser',
    enforce: 'pre',
    transform(code, id) {
      return /fengari[\\/]src[\\/]luaconf\.js$/.test(id) ? fengariBrowser(code) : undefined;
    },
  }, {
    name: 'simulator-resources',
    async buildStart() { await updateAvatarIndex(); },
    configureServer(server) {
      server.middlewares.use(chartPacks(server.config.root, server.config.base));
      server.middlewares.use((request, response, next) => {
        const url = request.url?.split('?')[0];
        if (url === '/isolation-service-worker.js') {
          response.setHeader('Content-Type', 'text/javascript'); response.setHeader('Cache-Control', 'no-cache');
          createReadStream(resolve('src/render/video/isoworker.js')).pipe(response); return;
        }
        const match = url?.match(/^\/assets\/(ffmpeg(?:-mt)?)\/(ffmpeg-core\.(?:js|wasm|worker\.js))$/);
        if (!match) { next(); return; }
        const [, directory, name] = match;
        response.setHeader('Content-Type', name.endsWith('.wasm') ? 'application/wasm' : 'text/javascript');
        const stream = createReadStream(resolve(directory === 'ffmpeg-mt' ? 'node_modules/@ffmpeg/core-mt/dist/esm' : 'node_modules/@ffmpeg/core/dist/esm', name));
        stream.on('error', next); stream.pipe(response);
      });
      const refresh = (path: string) => {
        if (/[/\\]assets[/\\]avatars[/\\].+\.(png|jpe?g|webp)$/i.test(path)) void updateAvatarIndex();
      };
      server.watcher.on('add', refresh).on('unlink', refresh);
    },
    configurePreviewServer(server) {
      server.middlewares.use(chartPacks(resolve(server.config.root, server.config.build.outDir), server.config.base));
    },
    async closeBundle() {
      const native = mode === 'native';
      const outDir = outputDirectory(mode);
      await cp(resolve('node_modules/@ffmpeg/core/dist/esm'), resolve(outDir, 'assets/ffmpeg'), { recursive: true });
      if (!native) {
        await cp(resolve('node_modules/@ffmpeg/core-mt/dist/esm'), resolve(outDir, 'assets/ffmpeg-mt'), { recursive: true });
        await cp(resolve('src/render/video/isoworker.js'), resolve('dist/isolation-service-worker.js'));
      }
      await cp(resolve('third-party'), resolve(outDir, 'third-party'), { recursive: true });
      await cp(resolve('assets'), resolve(outDir, 'assets'), {
        recursive: true,
        filter: source => {
          if (!native) return true;
          const path = relative(resolve('assets'), source).split(sep).join('/');
          return path !== 'library' && path !== 'builtin/april251';
        },
      });
    },
  }],
}));
