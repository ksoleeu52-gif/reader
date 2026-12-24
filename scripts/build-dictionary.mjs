// Builds public/dict/en.bin, a gzipped "word<TAB>pos|definition..." list, from WordNet.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
const src = path.join(import.meta.dirname, '../node_modules/wordnet-db/dict');
const words = new Map();
for (const [file, pos, keep] of [['noun', 'n', 4], ['verb', 'v', 4], ['adj', 'a', 4], ['adv', 'r', 3]]) {
  const data = fs.readFileSync(path.join(src, 'data.' + file));
  for (const line of fs.readFileSync(path.join(src, 'index.' + file), 'utf8').split('\n')) {
    if (!line || line.startsWith(' ')) continue;
    const f = line.trim().split(' ');
    const lemma = f[0].replaceAll('_', ' ');
    // Single words only, plus hyphenated ones; a reader taps one word at a time.
    if (/[\s\d]/.test(lemma) || lemma.length < 2 && !['a', 'i', 'o'].includes(lemma)) continue;
    const offsets = f.slice(-+f[2]).slice(0, keep);
    const senses = offsets.map((o) => {
      const end = data.indexOf(10, +o);
      const gloss = data.toString('utf8', +o, end).split(' | ')[1].trim();
      const example = /"([^"]{8,90})"/.exec(gloss)?.[1];
      const def = gloss.replace(/;\s*".*$/, '').replace(/^"|"$/g, '').trim();
      return pos + '|' + def + (example ? '|' + example : '');
    });
    words.set(lemma, [...(words.get(lemma) ?? []), ...senses]);
  }
}
const out = [...words].sort(([a], [b]) => (a < b ? -1 : 1)).map(([w, s]) => w + '\t' + s.join('\t')).join('\n');
const gz = zlib.gzipSync(out, { level: 9 });
const dir = path.join(import.meta.dirname, '../public/dict');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'en.bin'), gz);
const list = zlib.gzipSync([...words.keys()].filter((w) => /^[a-z]+$/.test(w)).sort().join('\n'), { level: 9 });
fs.writeFileSync(path.join(dir, '../words.bin'), list);
console.log('word list', list.length);
console.log(words.size, 'words', (gz.length / 1e6).toFixed(1), 'MB', gz.length);
