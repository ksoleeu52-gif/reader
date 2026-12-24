// Joins screenshots side by side for review. Usage: node scripts/sheet.mjs out a b c
import fs from 'node:fs';
import { launch } from './browser.mjs';
const [out, ...names] = process.argv.slice(2);
const b = await launch('sheet-' + out);
const p = await b.newPage();
await p.setViewport({ width: names.length * 420 + 10, height: 800 });
await p.setContent(`<body style="margin:8px;display:flex;gap:8px;background:#888">${names.map((n) => `<img style="height:780px" src="data:image/png;base64,${fs.readFileSync(`shots/${n}.png`, 'base64')}">`).join('')}`);
await p.screenshot({ path: `shots/${out}.png` });
await b.close();
