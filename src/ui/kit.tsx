import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { useBackToClose } from '../lib/overlays.ts';
import { Close } from './icons.tsx';

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { kind?: 'main' | 'quiet' | 'plain' | 'danger' };
export function Button({ kind = 'quiet', className = '', ...p }: BtnProps) {
  const look = {
    main: 'bg-accent text-on',
    quiet: 'bg-raise text-ink',
    plain: 'text-accent',
    danger: 'bg-raise text-warn',
  }[kind];
  return <button type="button" {...p} className={`min-h-12 rounded-xl px-5 font-semibold disabled:opacity-45 ${look} ${className}`} />;
}
export function IconButton({ label, className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button type="button" aria-label={label} title={label} {...p} className={`grid size-12 shrink-0 place-items-center rounded-full disabled:opacity-35 ${className}`} />;
}

/** A panel that slides up from the bottom. Closes by dragging down, tapping outside, Escape or the back gesture. */
export function Sheet({ title, onClose, children, tall, action, clear }: { title: string; onClose(): void; children: ReactNode; tall?: boolean; action?: ReactNode; /** Leaves the page behind undimmed. */ clear?: boolean }) {
  const panel = useRef<HTMLDivElement>(null);
  useBackToClose(true, onClose);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus({ preventScroll: true });
    return () => before?.focus?.({ preventScroll: true });
  }, []);
  const drag = useRef<{ y: number; t: number } | null>(null);
  const keys = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Escape') onClose();
    if (e.key !== 'Tab') return;
    const f = [...panel.current!.querySelectorAll<HTMLElement>('button:not(:disabled),input,textarea,select,a[href]')].filter((x) => x.offsetParent);
    if (!f.length) return;
    const [a, z] = [f[0], f[f.length - 1]];
    if (e.shiftKey && (document.activeElement === a || document.activeElement === panel.current)) e.preventDefault(), z.focus();
    else if (!e.shiftKey && document.activeElement === z) e.preventDefault(), a.focus();
  };
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center" onKeyDown={keys}>
      <div className={`scrim absolute inset-0 ${clear ? "" : "bg-black/45"}`} onClick={onClose} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={`sheet relative flex w-full max-w-xl flex-col rounded-t-2xl border-t border-line bg-paper outline-none ${tall ? 'h-[85dvh]' : clear ? 'max-h-[58dvh]' : 'max-h-[85dvh]'}`}
      >
        <div
          className="flex shrink-0 touch-none items-center gap-2 py-2 pl-5 pr-2"
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest('button')) return;
            drag.current = { y: e.clientY, t: e.timeStamp };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (drag.current) panel.current!.style.transform = `translateY(${Math.max(0, e.clientY - drag.current.y)}px)`;
          }}
          onPointerUp={(e) => {
            if (!drag.current) return;
            const d = e.clientY - drag.current.y;
            const fast = d / Math.max(1, e.timeStamp - drag.current.t) > 0.5;
            drag.current = null;
            if (d > 110 || (d > 30 && fast)) onClose();
            else panel.current!.style.transform = '';
          }}
          onPointerCancel={() => ((drag.current = null), (panel.current!.style.transform = ''))}
        >
          <h2 className="font-title grow truncate text-xl">{title}</h2>
          {action}
          <IconButton label="Close" onClick={onClose}>
            <Close />
          </IconButton>
        </div>
        <div className="min-h-0 grow overflow-y-auto overscroll-contain px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">{children}</div>
      </div>
    </div>
  );
}

export function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string; style?: React.CSSProperties }[]; onChange(v: T): void }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-1 rounded-xl bg-raise p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          style={o.style}
          className={`min-h-11 rounded-lg px-1 text-[0.94rem] ${value === o.value ? 'bg-accent font-semibold text-on' : ''}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Slider({ label, value, min, max, step, onChange, onDone, show }: { label: string; value: number; min: number; max: number; step: number; onChange(v: number): void; onDone?(v: number): void; show?: string }) {
  return (
    <label className="block">
      {show !== undefined && (
        <span className="flex justify-between text-[0.94rem]">
          <span>{label}</span>
          <span className="tabular-nums text-soft">{show}</span>
        </span>
      )}
      <input
        type="range"
        aria-label={label}
        aria-valuetext={show}
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ ['--fill' as any]: `${((value - min) / Math.max(1e-6, max - min)) * 100}%` }}
        onChange={(e) => onChange(+e.target.value)}
        onPointerUp={(e) => onDone?.(+e.currentTarget.value)}
        onKeyUp={(e) => onDone?.(+e.currentTarget.value)}
      />
    </label>
  );
}

export function Field({ label, ...p }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block">
      <span className="mb-1 block text-[0.94rem] text-soft">{label}</span>
      <input {...p} className="min-h-12 w-full rounded-xl border border-line bg-paper px-4 text-base" />
    </label>
  );
}

export interface Note {
  text: string;
  action?: { label: string; run(): void };
  sticky?: boolean;
}
let push: ((n: Note | null) => void) | null = null;
export const toast = (n: Note | null) => push?.(n);
export function Toasts() {
  const [note, set] = useState<Note | null>(null);
  push = set;
  useEffect(() => {
    if (!note || note.sticky) return;
    const t = setTimeout(() => set(null), note.action ? 6000 : 4000);
    return () => clearTimeout(t);
  }, [note]);
  if (!note) return null;
  return (
    <div role="status" className="toast fixed inset-x-3 z-50 mx-auto flex max-w-md items-center gap-2 rounded-xl bg-ink py-1 pl-4 pr-1 text-paper">
      <span className="grow py-2.5 text-[0.94rem]">{note.text}</span>
      {note.action && (
        <button type="button" className="min-h-11 shrink-0 px-3 font-semibold underline underline-offset-4" onClick={() => (set(null), note.action!.run())}>
          {note.action.label}
        </button>
      )}
      <IconButton label="Dismiss" className="size-11" onClick={() => set(null)}>
        <Close size={18} />
      </IconButton>
    </div>
  );
}
