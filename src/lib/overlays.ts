import { useEffect, useRef } from 'react';

// Android's back gesture should close the top panel, then the book, before leaving the app.
const stack: { close(): void }[] = [];
let guarded = false;
let ignore = 0;

addEventListener('popstate', () => {
  if (ignore) return void ignore--;
  guarded = false;
  const top = stack.pop();
  if (!top) return;
  if (stack.length) guard();
  top.close();
});
function guard() {
  if (guarded) return;
  guarded = true;
  history.pushState({ reader: 1 }, '');
}

/** While `open`, the back gesture calls `close`. */
export function useBackToClose(open: boolean, close: () => void) {
  const fn = useRef(close);
  fn.current = close;
  useEffect(() => {
    if (!open) return;
    const me = { close: () => fn.current() };
    stack.push(me);
    guard();
    return () => {
      const i = stack.indexOf(me);
      if (i < 0) return;
      stack.splice(i, 1);
      // Wait a moment: another panel often opens as this one closes and can reuse the history entry.
      setTimeout(() => {
        if (!stack.length && guarded) {
          guarded = false;
          ignore++;
          history.back();
        }
      }, 60);
    };
  }, [open]);
}
