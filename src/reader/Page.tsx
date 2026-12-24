import { memo, useLayoutEffect, useRef } from 'react';
import { buildPage } from './dom.ts';
import type { Layout, PageRef } from './layout.ts';

interface Props {
  layout: Layout;
  at: PageRef;
  header: string;
  left: string;
  right: string;
}
/** One page of text with its running title and footer. */
export const Page = memo(
  function Page({ layout, at, header, left, right }: Props) {
    const body = useRef<HTMLDivElement>(null);
    useLayoutEffect(() => {
      body.current!.replaceChildren(buildPage(layout.text, layout.start(at), layout.end(at), layout.isChapterStart));
    }, [layout, at.chapter, at.index]);
    const { font, size, lineHeight, justify, width, height } = layout.geo;
    return (
      <div className="absolute inset-0">
        <p className="absolute inset-x-8 top-[env(safe-area-inset-top)] h-9 truncate pt-3 text-center text-[0.8rem] text-soft">{at.index > 0 ? header : ''}</p>
        <div className="page-frame">
          <div
            ref={body}
            data-page
            data-justify={justify ? '1' : '0'}
            className="page mx-auto"
            style={{ width, height, ['--read-font' as any]: font, ['--read-size' as any]: size + 'px', ['--read-lh' as any]: lineHeight + 'px' }}
          />
        </div>
        <p className="absolute inset-x-6 bottom-[env(safe-area-inset-bottom)] mx-auto flex h-13 max-w-[40rem] items-center justify-between text-[0.8rem] tabular-nums text-soft">
          <span>{left}</span>
          <span>{right}</span>
        </p>
      </div>
    );
  },
  (a, b) => a.layout === b.layout && a.at.chapter === b.at.chapter && a.at.index === b.at.index && a.header === b.header && a.left === b.left && a.right === b.right,
);
