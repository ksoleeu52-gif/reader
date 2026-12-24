import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const root = import.meta.dirname;

/** Copies the speech and PDF runtimes into public/ so the app never needs a CDN. */
function runtimeAssets(): Plugin {
  return {
    name: 'runtime-assets',
    buildStart() {
      const ort = path.join(root, 'public/ort');
      fs.mkdirSync(ort, { recursive: true });
      const src = path.join(root, 'node_modules/@huggingface/transformers/dist');
      for (const f of ['ort-wasm-simd-threaded.jsep.mjs', 'ort-wasm-simd-threaded.jsep.wasm'])
        fs.copyFileSync(path.join(src, f), path.join(ort, f));
      for (const d of ['wasm', 'cmaps', 'standard_fonts'])
        fs.cpSync(path.join(root, 'node_modules/pdfjs-dist', d), path.join(root, 'public/pdfjs', d), { recursive: true });
    },
  };
}

/** Writes sw.js with the list of files to keep offline. */
function serviceWorker(): Plugin {
  return {
    name: 'service-worker',
    apply: 'build',
    closeBundle() {
      const dist = path.join(root, 'dist');
      if (!fs.existsSync(dist)) return;
      // The bundler emits a second copy of the speech runtime; the app uses the one in ort/.
      for (const f of fs.readdirSync(path.join(dist, 'assets')))
        if (/^ort-wasm.*\.wasm$/.test(f)) fs.rmSync(path.join(dist, 'assets', f));
      const files: string[] = [];
      const walk = (d: string) => {
        for (const e of fs.readdirSync(d, { withFileTypes: true })) {
          const p = path.join(d, e.name);
          if (e.isDirectory()) walk(p);
          else files.push(path.relative(dist, p).replaceAll('\\', '/'));
        }
      };
      walk(dist);
      // Large optional downloads and rarely needed files are cached on first use instead.
      const skip = /^(ort|dict|pdfjs\/cmaps|pdfjs\/standard_fonts)\/|^sw\.js$|^\.nojekyll$|\.map$|\.wasm$|\.woff$|(cyrillic|greek|vietnamese)/;
      const precache = files.filter((f) => !skip.test(f)).sort();
      const hash = crypto.createHash('sha256');
      for (const f of precache) hash.update(f).update(fs.readFileSync(path.join(dist, f)));
      const sw = fs
        .readFileSync(path.join(root, 'sw/sw.js'), 'utf8')
        .replace('__VERSION__', hash.digest('hex').slice(0, 12))
        .replace('__PRECACHE__', JSON.stringify(['./', ...precache]));
      fs.writeFileSync(path.join(dist, 'sw.js'), sw);
      fs.writeFileSync(path.join(dist, '.nojekyll'), '');
    },
  };
}

const headers = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

export default defineConfig({
  base: './',
  define: { __DICT_BYTES__: fs.statSync(path.join(root, 'public/dict/en.bin')).size },
  plugins: [runtimeAssets(), react(), tailwindcss(), serviceWorker()],
  server: { headers },
  worker: { format: 'es' },
  build: {
    target: 'es2023',
    chunkSizeWarningLimit: 3000,
    rolldownOptions: { input: { main: path.join(root, 'index.html'), voice: path.join(root, 'voice-test.html') } },
  },
});
