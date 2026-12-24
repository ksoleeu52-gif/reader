// Scores the reflow against the known text of each sample. Usage: node scripts/score-reflow.mjs [name...] [-v]
import fs from 'node:fs';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { extractPages, readOutline, looksScanned } from '../src/import/extract.ts';
import { reflow } from '../src/import/reflow.ts';
import zlib from 'node:zlib';
const list = new Set(zlib.gunzipSync(fs.readFileSync('public/words.bin')).toString().split('\n'));
const args = process.argv.slice(2);
const verbose = args.includes('-v');
const names = args.filter((a) => a !== '-v');
const norm = (s) => s.replace(/\s+/g, ' ').trim();
let failed = false;
for (const name of names.length ? names : ['time-machine', 'frankenstein', 'lantern', 'blocks', 'scanned']) {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(`samples/${name}.pdf`)), verbosity: 0, fontExtraProperties: true, standardFontDataUrl: 'node_modules/pdfjs-dist/standard_fonts/' }).promise;
  const t0 = performance.now();
  const raw = await extractPages(doc, () => {});
  const outline = await readOutline(doc);
  if (looksScanned(raw)) { console.log(name, 'scanned'); continue; }
  const t1 = performance.now();
  const r = reflow(raw, outline, list);
  const t2 = performance.now();
  const truth = JSON.parse(fs.readFileSync(`samples/${name}.json`, 'utf8'));
  const want = truth.flatMap((c) => c.body.filter((p) => p !== '***').map(norm));
  const got = r.blocks.filter((b) => b.k === 'p' || b.k === 'v').map((b) => norm(b.t));
  const have = new Set(got);
  const wanted = new Set(want);
  const missing = want.filter((p) => !have.has(p));
  const extra = got.filter((p) => !wanted.has(p));
  const scenes = r.blocks.filter((b) => b.k === 's').length;
  const wantScenes = truth.flatMap((c) => c.body).filter((p) => p === '***').length;
  const wantIt = truth.flatMap((c) => c.italics).map(norm);
  const gotIt = r.blocks.flatMap((b) => (b.i ?? []).map(([a, z]) => norm(b.t.slice(a, z))));
  const itOk = wantIt.filter((x) => gotIt.includes(x)).length;
  const exact = (1 - missing.length / want.length) * 100;
  if (exact < 95) failed = true;
  console.log(`${name}: ${doc.numPages} pages, outline ${outline.length}, extract ${(t1 - t0) | 0}ms, reflow ${(t2 - t1) | 0}ms`);
  console.log(`  paragraphs exact ${exact.toFixed(1)}% of ${want.length}, extra ${extra.length}; scene breaks ${scenes}/${wantScenes}; italics ${itOk}/${wantIt.length}`);
  console.log(`  chapters ${r.chapters.length} (want ${truth.length}): ${r.chapters.map((c) => c.title).join(' | ').slice(0, 400)}`);
  if (verbose) {
    // Show where each missing paragraph first differs from the closest one found.
    for (const m of missing.slice(0, 14)) {
      const near = extra.map((e) => { let i = 0; while (i < m.length && e[i] === m[i]) i++; return [i, e]; }).sort((a, b) => b[0] - a[0])[0] ?? [0, ''];
      console.log(`  want "${m.slice(Math.max(0, near[0] - 25), near[0] + 40)}"\n   got "${near[1].slice(Math.max(0, near[0] - 25), near[0] + 40)}"`);
    }
  }
}
process.exit(failed ? 1 : 0);
