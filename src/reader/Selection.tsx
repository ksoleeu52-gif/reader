import { Copy, Pen, Search, Speaker } from '../ui/icons.tsx';
import { toast } from '../ui/kit.tsx';
import type { Span } from './Reader.tsx';
import type { BookText } from './text.ts';

const sentences = new Intl.Segmenter('en', { granularity: 'sentence' });
interface Props {
  text: BookText;
  span: Span;
  onSpan(s: Span): void;
  onHighlight(): void;
  onNote(): void;
  onDefine(word: string): void;
  onListen(): void;
  onClose(): void;
}
/** Actions for the held word or passage, along the bottom where a thumb can reach. */
export function SelectionBar({ text, span, onSpan, onHighlight, onNote, onDefine, onListen, onClose }: Props) {
  const words = text.slice(span.from, span.to);
  const single = !/\s/.test(words.trim());
  const b = text.blockAt(span.from);
  const s = text.starts[b];
  const t = text.blocks[b].t;
  const sentence = () => {
    const seg = sentences.segment(t).containing(Math.min(span.from - s, t.length - 1))!;
    onSpan({ from: s + seg.index, to: Math.max(span.to, s + seg.index + seg.segment.trimEnd().length) });
  };
  const chip = 'min-h-11 rounded-full bg-raise px-4 text-[0.94rem]';
  const act = 'flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl text-[0.8rem] disabled:opacity-35';
  return (
    <div className="sheet absolute inset-x-0 bottom-0 z-30 border-t border-line bg-paper pb-[env(safe-area-inset-bottom)]" role="toolbar" aria-label="Selected text">
      <div className="mx-auto max-w-xl px-2 pt-2">
        <div className="flex gap-2 px-2">
          <button type="button" className={chip} onClick={sentence}>
            Whole sentence
          </button>
          <button type="button" className={chip} onClick={() => onSpan({ from: s, to: Math.max(span.to, s + t.length) })}>
            Whole paragraph
          </button>
        </div>
        <div className="grid grid-cols-5">
          <button type="button" className={act} disabled={!single} onClick={() => onDefine(words.trim())}>
            <Search />
            Define
          </button>
          <button type="button" className={act} onClick={onHighlight}>
            <span className="grid size-6 place-items-center rounded-md bg-[var(--mark)] text-sm font-semibold">A</span>
            Highlight
          </button>
          <button type="button" className={act} onClick={onNote}>
            <Pen />
            Note
          </button>
          <button type="button" className={act} onClick={onListen}>
            <Speaker />
            Listen
          </button>
          <button
            type="button"
            className={act}
            onClick={() =>
              navigator.clipboard.writeText(words).then(
                () => (toast({ text: 'Copied.' }), onClose()),
                () => toast({ text: 'Copying is blocked in this browser.' }),
              )
            }
          >
            <Copy />
            Copy
          </button>
        </div>
      </div>
    </div>
  );
}
