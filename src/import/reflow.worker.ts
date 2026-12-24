/// <reference lib="webworker" />
import { reflow, type OutlineEntry, type RawPage } from './reflow.ts';
self.onmessage = async (e: MessageEvent<{ pages: RawPage[]; outline: OutlineEntry[]; wordsUrl: string }>) => {
  try {
    // The word list only improves hyphens, so carry on without it if it cannot be read.
    const list = await fetch(e.data.wordsUrl)
      .then((r) => new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).text())
      .catch(() => '');
    self.postMessage({ ok: reflow(e.data.pages, e.data.outline, new Set(list.split('\n'))) });
  } catch (err) {
    self.postMessage({ error: String(err) });
  }
};
