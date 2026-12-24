import { useEffect, useImperativeHandle, useLayoutEffect, useRef, type ReactNode, type Ref } from 'react';
import { flushSync } from 'react-dom';
import { curl } from './curl.ts';
import type { Settings } from '../lib/types.ts';

export interface TurnerHandle {
  turn(dir: 1 | -1): void;
  /** The element showing the current page. */
  current(): HTMLElement | null;
}
interface Slot {
  key: string;
  node: ReactNode;
}
interface Props {
  prev: Slot | null;
  cur: Slot;
  next: Slot | null;
  mode: Settings['turn'];
  onTurn(dir: 1 | -1): void;
  onTap(x: number, y: number, zone: 'left' | 'middle' | 'right'): void;
  onHold?(x: number, y: number): void;
  onHoldMove?(x: number, y: number): void;
  onHoldEnd?(): void;
  onDragStart?(): void;
  zoomable?: boolean;
  ref?: Ref<TurnerHandle>;
}

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const EDGE = 0.24;
const ease = (t: number) => 1 - (1 - t) ** 3;

/** Shows one page and turns it by swipe, edge tap or key. Pages follow the finger, then settle in under 300ms. */
export function PageTurner(p: Props) {
  const root = useRef<HTMLDivElement>(null);
  const slots = useRef(new Map<string, HTMLDivElement>());
  const flap = useRef<HTMLDivElement>(null);
  const shade = useRef<HTMLDivElement>(null);
  const cast = useRef<HTMLDivElement>(null);
  const props = useRef(p);
  props.current = p;
  const anim = useRef<{ stop(commit: boolean): void } | null>(null);
  const tilt = useRef(0.6);

  const mode = () => (reduced.matches ? 'none' : props.current.mode);
  const el = (s: Slot | null) => (s ? slots.current.get(s.key) : undefined);

  /** Positions every layer for a turn that is `t` (0 to 1) complete in direction `dir`. */
  const place = (dir: 1 | -1 | 0, t: number) => {
    const { prev, cur, next } = props.current;
    const box = root.current!;
    const w = box.clientWidth;
    const h = box.clientHeight;
    const [a, b, c] = [el(prev), el(cur), el(next)];
    for (const s of [a, b, c]) if (s) (s.style.transform = ''), (s.style.clipPath = ''), (s.style.visibility = 'hidden'), (s.style.zIndex = '1');
    if (b) b.style.visibility = 'visible';
    flap.current!.style.visibility = cast.current!.style.visibility = 'hidden';
    if (!dir || t <= 0) return;
    if (mode() === 'slide') {
      const other = dir > 0 ? c : a;
      if (b) b.style.transform = `translate3d(${-dir * t * w}px,0,0)`;
      if (other) (other.style.visibility = 'visible'), (other.style.transform = `translate3d(${dir * (1 - t) * w}px,0,0)`);
    } else if (mode() === 'curl') {
      // Turning back plays the same curl in reverse with the previous page on top.
      const top = dir > 0 ? b : a;
      const under = dir > 0 ? c : b;
      const g = curl(w, h, dir > 0 ? t : 1 - t, tilt.current);
      if (!top) return;
      if (under) under.style.visibility = 'visible';
      top.style.visibility = 'visible';
      top.style.zIndex = '3';
      top.style.clipPath = g.stay;
      const f = flap.current!;
      f.style.visibility = 'visible';
      f.style.clipPath = g.folded;
      f.style.transform = g.matrix;
      shade.current!.style.background = `linear-gradient(${g.deg}deg, rgb(0 0 0/.26) ${g.at}px, rgb(0 0 0/.05) ${g.at + 26}px, rgb(255 255 255/.10) ${g.at + 60}px, rgb(0 0 0/.07) ${g.at + 150}px)`;
      const s = cast.current!;
      s.style.visibility = 'visible';
      s.style.background = `linear-gradient(${g.deg}deg, transparent ${g.at}px, rgb(0 0 0/.30) ${g.at}px, transparent ${g.at + 46}px)`;
    }
  };

  const settle = (dir: 1 | -1, from: number, commit: boolean, speed = 0) => {
    const end = commit ? 1 : 0;
    const finish = (done: boolean) => {
      cancelAnimationFrame(raf);
      anim.current = null;
      if (done) flushSync(() => props.current.onTurn(dir));
      place(0, 0);
    };
    let raf = 0;
    if (mode() === 'none') return finish(commit);
    const span = Math.abs(end - from);
    const base = mode() === 'curl' ? 265 : 240;
    const ms = Math.max(110, Math.min(base, speed > 0.4 ? (span * root.current!.clientWidth) / speed : base * Math.sqrt(span)));
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, Math.max(0, (now - t0) / ms));
      place(dir, from + (end - from) * ease(k));
      if (k < 1) raf = requestAnimationFrame(step);
      else finish(commit);
    };
    anim.current = { stop: () => finish(commit) };
    raf = requestAnimationFrame(step);
  };

  const turn = (dir: 1 | -1) => {
    anim.current?.stop(true);
    const { next, prev } = props.current;
    if (!(dir > 0 ? next : prev)) return;
    tilt.current = 0.6;
    settle(dir, 0, true);
  };
  useImperativeHandle(p.ref, () => ({ turn, current: () => el(props.current.cur) ?? null }));

  useLayoutEffect(() => {
    if (!anim.current) place(0, 0);
  });

  useEffect(() => {
    const box = root.current!;
    let id = -1;
    let x0 = 0;
    let y0 = 0;
    let state: 'idle' | 'down' | 'drag' | 'hold' | 'dead' = 'idle';
    let dir: 1 | -1 = 1;
    let last = { x: 0, t: 0, v: 0 };
    let timer = 0;

    const down = (e: PointerEvent) => {
      if (id !== -1) {
        // A second finger: leave the gesture to pinch zoom.
        clearTimeout(timer);
        if (state === 'drag') settle(dir, progress(last.x), false);
        state = 'dead';
        return;
      }
      if (e.button) return;
      anim.current?.stop(true);
      id = e.pointerId;
      [x0, y0] = [e.clientX, e.clientY];
      last = { x: x0, t: e.timeStamp, v: 0 };
      state = 'down';
      if (props.current.onHold)
        timer = window.setTimeout(() => {
          if (state !== 'down') return;
          state = 'hold';
          navigator.vibrate?.(8);
          box.setPointerCapture(id);
          props.current.onHold!(x0, y0);
        }, 380);
    };
    const progress = (x: number) => {
      const t = ((x0 - x) * dir) / box.clientWidth;
      const has = dir > 0 ? props.current.next : props.current.prev;
      // At either end of the book the page resists instead of turning.
      return has ? Math.max(0, Math.min(1, t)) : 0;
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      const dx = e.clientX - x0;
      const dy = e.clientY - y0;
      if (state === 'hold') return props.current.onHoldMove?.(e.clientX, e.clientY);
      if (state === 'down') {
        if (Math.hypot(dx, dy) < 9) return;
        clearTimeout(timer);
        if (Math.abs(dx) < Math.abs(dy) * 1.1 || (visualViewport?.scale ?? 1) > 1.05) return void (state = 'dead');
        if (e.pointerType === 'mouse' && props.current.onHold) {
          // On a laptop, dragging selects text; pages turn with keys, clicks or the wheel.
          state = 'hold';
          box.setPointerCapture(id);
          props.current.onHold(x0, y0);
          return props.current.onHoldMove?.(e.clientX, e.clientY);
        }
        state = 'drag';
        dir = dx < 0 ? 1 : -1;
        const f = (y0 - box.getBoundingClientRect().top) / box.clientHeight;
        tilt.current = Math.max(-1, Math.min(1, (f - 0.5) * 2.2));
        box.setPointerCapture(id);
        props.current.onDragStart?.();
      }
      if (state !== 'drag') return;
      const dt = e.timeStamp - last.t;
      if (dt > 0) last = { x: e.clientX, t: e.timeStamp, v: last.v * 0.4 + ((e.clientX - last.x) / dt) * 0.6 };
      if (dx < 0 !== dir > 0 && Math.abs(dx) > 2) dir = dx < 0 ? 1 : -1;
      place(dir, progress(e.clientX));
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      clearTimeout(timer);
      id = -1;
      const s = state;
      state = 'idle';
      if (s === 'hold') return props.current.onHoldEnd?.();
      if (s === 'drag') {
        const dx = e.clientX - x0;
        const has = dir > 0 ? props.current.next : props.current.prev;
        const v = -last.v * dir; // pixels per ms in the turning direction
        const far = mode() === 'none' ? Math.abs(dx) > 40 : progress(e.clientX) > 0.35;
        const go = e.type !== 'pointercancel' && !!has && v > -0.15 && (far || v > 0.3);
        return settle(dir, mode() === 'none' ? 0 : progress(e.clientX), go, Math.abs(v));
      }
      if (s !== 'down' || e.type === 'pointercancel') return;
      const r = box.getBoundingClientRect();
      const f = (e.clientX - r.left) / r.width;
      props.current.onTap(e.clientX, e.clientY, f < EDGE ? 'left' : f > 1 - EDGE ? 'right' : 'middle');
    };
    const menu = (e: Event) => e.preventDefault();
    let wheelAt = 0;
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey) return;
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(d) < 12 || e.timeStamp - wheelAt < 380) return;
      wheelAt = e.timeStamp;
      turn(d > 0 ? 1 : -1);
    };
    box.addEventListener('pointerdown', down);
    box.addEventListener('pointermove', move);
    box.addEventListener('pointerup', up);
    box.addEventListener('pointercancel', up);
    box.addEventListener('contextmenu', menu);
    box.addEventListener('wheel', wheel, { passive: true });
    return () => {
      clearTimeout(timer);
      box.removeEventListener('pointerdown', down);
      box.removeEventListener('pointermove', move);
      box.removeEventListener('pointerup', up);
      box.removeEventListener('pointercancel', up);
      box.removeEventListener('contextmenu', menu);
      box.removeEventListener('wheel', wheel);
    };
  }, []);

  const list = [p.prev, p.cur, p.next].filter((s): s is Slot => !!s);
  return (
    <div ref={root} className="turner" style={{ touchAction: p.zoomable ? 'pinch-zoom' : 'none' }}>
      {list.map((s) => (
        <div
          key={s.key}
          className="slot"
          aria-hidden={s.key !== p.cur.key}
          ref={(n) => {
            if (n) slots.current.set(s.key, n);
            else slots.current.delete(s.key);
          }}
        >
          {s.node}
        </div>
      ))}
      <div ref={cast} className="cast" />
      <div ref={flap} className="flap">
        <div ref={shade} />
      </div>
    </div>
  );
}
