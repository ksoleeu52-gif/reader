import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { OutlineEntry, RawPage } from './reflow.ts';

const isItalic = (name: string) => /ital|obliq|slant|(?:^|[-,+])(?:\w*(?:It|Obl))(?:MT|PS|Std|Pro)?$/i.test(name) || /-(?:BoldIt|It|LtIt|SemiboldIt|MediumIt)\b/.test(name);
const isBold = (name: string) => /bold|black|heavy|semibold|demi/i.test(name);

/** Reads positioned text from every page. Yields between pages so the screen stays responsive. */
export async function extractPages(doc: PDFDocumentProxy, onPage: (done: number, total: number) => void, signal?: AbortSignal): Promise<RawPage[]> {
  const fonts = new Map<string, { it: boolean; b: boolean }>();
  const pages: RawPage[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    signal?.throwIfAborted();
    const page = await doc.getPage(n);
    const view = page.getViewport({ scale: 1 });
    const content = await page.getTextContent({ includeMarkedContent: false } as any);
    const unknown = new Set<string>();
    for (const it of content.items as any[]) if (it.str?.trim() && !fonts.has(it.fontName)) unknown.add(it.fontName);
    if (unknown.size) {
      // Real font names, which tell us what is italic, only arrive once the page's drawing commands are read.
      await page.getOperatorList();
      for (const f of unknown) {
        let name = '';
        try {
          const o = page.commonObjs.has(f) ? page.commonObjs.get(f) : null;
          name = o?.name ?? '';
          fonts.set(f, { it: isItalic(name) || !!o?.italic, b: isBold(name) || !!o?.bold || !!o?.black });
        } catch {
          fonts.set(f, { it: false, b: false });
        }
      }
    }
    const [a, b, c, d, e, f] = view.transform;
    const items = [];
    for (const it of content.items as any[]) {
      if (!it.str) continue;
      const t = it.transform;
      // Skip sideways text such as watermarks along the margin.
      if (Math.abs(t[1]) > Math.abs(t[0]) * 0.2 && Math.abs(t[1]) > 0.5 && view.rotation === 0) continue;
      const font = fonts.get(it.fontName);
      const size = Math.hypot(t[2], t[3]) || it.height;
      const slanted = Math.abs(t[1]) < 0.01 && Math.abs(t[2]) > Math.abs(t[3]) * 0.12;
      items.push({
        s: it.str as string,
        x: a * t[4] + c * t[5] + e,
        y: b * t[4] + d * t[5] + f,
        w: it.width as number,
        h: size,
        ...(font?.it || slanted ? { it: true } : {}),
        ...(font?.b ? { b: true } : {}),
      });
    }
    pages.push({ w: view.width, h: view.height, items });
    page.cleanup();
    onPage(n, doc.numPages);
    if (n % 4 === 0) await new Promise((r) => setTimeout(r));
  }
  return pages;
}

export async function readOutline(doc: PDFDocumentProxy): Promise<OutlineEntry[]> {
  const out: OutlineEntry[] = [];
  const walk = async (nodes: any[], depth: number) => {
    for (const n of nodes) {
      try {
        const dest = typeof n.dest === 'string' ? await doc.getDestination(n.dest) : n.dest;
        if (dest?.[0] != null) {
          const page = typeof dest[0] === 'object' ? await doc.getPageIndex(dest[0]) : +dest[0];
          let y: number | undefined;
          if (dest[1]?.name === 'XYZ' && typeof dest[3] === 'number') {
            const view = (await doc.getPage(page + 1)).getViewport({ scale: 1 });
            y = view.convertToViewportPoint(0, dest[3])[1];
          }
          out.push({ title: n.title, page, y, depth });
        }
      } catch {
        /* a broken bookmark is not worth failing the import */
      }
      if (n.items?.length && depth < 2) await walk(n.items, depth + 1);
    }
  };
  await walk((await doc.getOutline()) ?? [], 0);
  return out;
}

/** Too little text to be a novel: photographs of pages. */
export function looksScanned(pages: RawPage[]): boolean {
  const chars = pages.map((p) => p.items.reduce((n, i) => n + i.s.trim().length, 0));
  const withText = chars.filter((c) => c > 80).length;
  return withText < Math.max(1, pages.length * 0.15);
}

const NAME = /^(?:\p{Lu}[\p{L}.’'-]*\s+){1,4}\p{Lu}[\p{L}.’'-]+$/u;
/** Looks for the author on the title page: "by Jane Smith", or a name straight after the title. */
export function authorFromText(lines: string[], title: string): string {
  const key = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const proper = (s: string) => (s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s.'’-])\p{L}/gu, (c) => c.toUpperCase()) : s);
  for (let i = 0; i < Math.min(lines.length, 14); i++) {
    const line = lines[i].trim();
    const by = /^(?:a novel\s+)?by\s+(.{4,50})$/i.exec(line)?.[1] ?? (/^by$/i.test(line) ? lines[i + 1]?.trim() : undefined);
    if (by && NAME.test(by)) return proper(by);
    if (i > 0 && line.length < 40 && key(lines[i - 1]) === key(title) && NAME.test(line) && !/^(?:an?|the|for|book|volume|part|chapter)\b|\bnovel\b/i.test(line)) return proper(line);
  }
  return '';
}

const JUNK = /^(?:untitled|unknown|title|author|admin|user|administrator|owner|document\d*|.*\.(?:docx?|pdf|indd|rtf|qxd|epub)|microsoft word.*|calibre.*|owner)$/i;

export function guessTitle(meta: { Title?: string; Author?: string }, fileName: string): { title: string; author: string } {
  const file = fileName.replace(/\.pdf$/i, '').replace(/[_+]+/g, ' ').replace(/\s*\((?:z-lib[^)]*|\d+)\)/gi, '').replace(/\s+/g, ' ').trim();
  let title = (meta.Title ?? '').trim();
  let author = (meta.Author ?? '').trim();
  if (JUNK.test(title) || title.length < 2) title = '';
  if (JUNK.test(author)) author = '';
  const parts = file.split(/\s+[-–—]\s+/);
  const by = /^(.+?)\s+by\s+([\p{Lu}][\p{L}.’' -]+)$/u.exec(file);
  if (!title) {
    if (by) (title = by[1]), (author ||= by[2]);
    else if (parts.length === 2) (title = parts[0]), (author ||= parts[1]);
    else title = file;
  }
  return { title: title || 'Untitled book', author };
}
