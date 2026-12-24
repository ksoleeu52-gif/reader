// Builds sample novel PDFs (and the text they should reflow to) from public-domain books on Project Gutenberg.
import fs from 'node:fs';
import path from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { launch } from './browser.mjs';
const dir = path.join(import.meta.dirname, '../samples');
fs.mkdirSync(dir, { recursive: true });
const get = async (id) => {
  const f = path.join(dir, id + '.txt');
  if (!fs.existsSync(f)) fs.writeFileSync(f, await (await fetch(`https://www.gutenberg.org/cache/epub/${id}/pg${id}.txt`)).text());
  const t = fs.readFileSync(f, 'utf8').replace(/\r/g, '');
  return t.slice(t.indexOf('***', t.indexOf('*** START') + 5) + 3, t.indexOf('*** END'));
};
const paras = (t) => t.split(/\n\s*\n/).map((p) => p.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean);
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const html = (s) => esc(s).replace(/_([^_]+)_/g, '<i>$1</i>');
const plain = (s) => s.replace(/_([^_]+)_/g, '$1');

const wells = paras(await get(35));
const start = wells.findLastIndex((p) => /^I\.\s+Introduction/i.test(p));
const machine = { title: 'The Time Machine', author: 'H. G. Wells', chapters: [] };
for (const p of wells.slice(start)) {
  const h = /^([IVX]+)\.\s+(.+)$/.exec(p);
  if (h && p.length < 60) machine.chapters.push({ title: `Chapter ${h[1]}`, sub: h[2], body: [] });
  else if (/^Epilogue$/i.test(p)) machine.chapters.push({ title: 'Epilogue', body: [] });
  else machine.chapters.at(-1).body.push(p);
}
const shelley = paras(await get(84));
const frank = { title: 'Frankenstein', author: 'Mary Shelley', chapters: [] };
for (const p of shelley.slice(shelley.findLastIndex((p) => /^Letter 1$/i.test(p)))) {
  if (/^(?:Letter|Chapter) \d+$/i.test(p)) frank.chapters.push({ title: p, body: [] });
  else frank.chapters.at(-1).body.push(p);
}
const mc = machine.chapters;
const lantern = {
  title: 'Lantern', author: 'Sample',
  chapters: ['Prologue', 'One', 'Two', 'Three', 'Epilogue'].map((title, i) => {
    const b = mc[i + 2].body.slice(0, 26);
    return { title, body: [...b.slice(0, 8), i % 2 ? '***' : '~gap~', ...b.slice(8, 17), '***', ...b.slice(17)] };
  }),
};

const render = (book, o) => `<!doctype html><html lang="en"><meta charset="utf-8"><title>${book.title}</title><meta name="author" content="${book.author}"><style>
@page { size: ${o.size}; margin: 22mm 18mm 20mm; ${o.footer ? `@bottom-center { content: ${o.footer}; font: 9pt Georgia; }` : ''} ${o.header ? `@top-center { content: "${book.title.toUpperCase()}"; font: 8.5pt Georgia; }` : ''} }
${o.header ? book.chapters.map((c, i) => `@page c${i}:left { @top-center { content: "${esc(c.sub ?? c.title)}"; font: italic 9pt Georgia; } @top-left { content: counter(page); font: 9pt Georgia } @bottom-center { content: none } } @page c${i}:right { @top-right { content: counter(page); font: 9pt Georgia } @bottom-center { content: none } } #c${i} { page: c${i}; }`).join('\n') : ''}
body { font: ${o.font}; text-align: justify; hyphens: auto; margin: 0; }
section { break-before: page; } h1 { font-size: 1.6em; text-align: center; margin: 3em 0 .3em; font-weight: ${o.weight ?? 'bold'}; hyphens: none } h2 { text-align: center; font-size: 1.1em; font-weight: normal; margin: 0 0 2em }
p { margin: 0 0 ${o.block ? '.8em' : 0}; text-indent: ${o.block ? 0 : '1.4em'}; orphans: 2; widows: 2 } h1 + p, h2 + p, .s + p, .g { text-indent: 0 }
.s { text-align: center; text-indent: 0; margin: 1em 0 } .g { margin-top: 2.6em }
${o.drop ? 'h2 + p::first-letter { font-size: 3.4em; float: left; line-height: .8; padding-right: .06em }' : ''}
.title { text-align: center; padding-top: 35%; break-after: page } .title b { font-size: 2.4em; display: block; hyphens: none }
</style><div class="title"><b>${book.title}</b><br>${book.author}</div>
${book.chapters.map((c, i) => `<section id="c${i}"><h1>${c.title}</h1>${c.sub ? `<h2>${esc(c.sub)}</h2>` : ''}${c.body.map((p, k) => (p === '***' ? '<p class="s">* * *</p>' : p === '~gap~' ? '' : `<p${c.body[k - 1] === '~gap~' ? ' class="g"' : ''}>${html(p)}</p>`)).join('\n')}</section>`).join('')}`;

const truth = (book) => book.chapters.map((c) => ({ title: c.title, sub: c.sub, body: c.body.map((p) => (p === '***' || p === '~gap~' ? '***' : plain(p))), italics: c.body.flatMap((p) => [...p.matchAll(/_([^_]+)_/g)].map((m) => m[1])) }));
const b = await launch('samples');
const make = async (name, book, o) => {
  const p = await b.newPage();
  await p.setContent(render(book, o));
  await p.pdf({ path: path.join(dir, name + '.pdf'), preferCSSPageSize: true, outline: !!o.outline, tagged: !!o.outline });
  fs.writeFileSync(path.join(dir, name + '.json'), JSON.stringify(truth(book)));
  await p.close();
};
await Promise.all([
  make('time-machine', machine, { size: '129mm 198mm', font: '10.5pt/1.4 Georgia', header: true, outline: true, drop: true }),
  make('frankenstein', frank, { size: '148mm 210mm', font: '11pt/1.45 "Times New Roman"', footer: 'counter(page)' }),
  make('lantern', lantern, { size: 'A5', font: '11pt/1.5 Cambria', footer: '"— " counter(page) " —"', weight: 'normal' }),
  make('blocks', { ...lantern, title: 'Blocks' }, { size: 'letter', font: '11pt/1.4 Arial', footer: '"Page " counter(page) " of " counter(pages)', block: true }),
]);
// A "scan": pictures of pages with no text behind them.
const p = await b.newPage();
await p.setViewport({ width: 620, height: 877 });
const scan = await PDFDocument.create();
for (let i = 0; i < 6; i++) {
  await p.setContent(`<body style="margin:70px 60px;font:19px/1.55 Georgia;background:#efe9dc;text-align:justify">${mc[1].body.slice(i * 3, i * 3 + 4).map((x) => `<p>${html(x).slice(0, 700)}</p>`).join('')}`);
  const img = await scan.embedJpg(await p.screenshot({ type: 'jpeg', quality: 70 }));
  scan.addPage([420, 594]).drawImage(img, { x: 0, y: 0, width: 420, height: 594 });
}
fs.writeFileSync(path.join(dir, 'scanned.pdf'), await scan.save());
await b.close();
for (const f of fs.readdirSync(dir)) console.log(f, fs.statSync(path.join(dir, f)).size);
