import { useEffect, useRef, useState } from 'react';
import { setSettings, useSettings } from '../lib/settings.ts';
import { DEFAULT_SETTINGS, type Settings } from '../lib/types.ts';
import { Button, Choice, IconButton, Sheet, Slider } from '../ui/kit.tsx';
import { Minus, Plus } from '../ui/icons.tsx';
import { FONTS } from './usePagination.ts';

const THEMES: { value: Settings['theme']; label: string; paper: string; ink: string }[] = [
  { value: 'light', label: 'Light', paper: '#fcfcfa', ink: '#222624' },
  { value: 'sepia', label: 'Sepia', paper: '#f3e8d3', ink: '#43362a' },
  { value: 'dark', label: 'Black', paper: '#000', ink: '#cdcac3' },
  { value: 'auto', label: 'Match device', paper: 'linear-gradient(115deg, #fcfcfa 50%, #000 50.5%)', ink: '#7d817e' },
];

/** Applies a slider while it moves, but only a few times a second because the pages are rebuilt each time. */
function useLive(value: number, apply: (v: number) => void): [number, (v: number) => void] {
  const [shown, setShown] = useState(value);
  const timer = useRef(0);
  useEffect(() => setShown(value), [value]);
  useEffect(() => () => clearTimeout(timer.current), []);
  return [
    shown,
    (v) => {
      setShown(v);
      clearTimeout(timer.current);
      timer.current = window.setTimeout(() => apply(v), 130);
    },
  ];
}

export function AppearanceSheet({ onClose }: { onClose(): void }) {
  const s = useSettings();
  const [leading, setLeading] = useLive(s.leading, (v) => setSettings({ leading: v }));
  const [margin, setMargin] = useLive(s.margin, (v) => setSettings({ margin: v }));
  const size = (d: number) => setSettings({ size: Math.max(13, Math.min(34, s.size + d)) });
  const d = DEFAULT_SETTINGS;
  const standard = s.size === d.size && s.leading === d.leading && s.margin === d.margin && s.font === d.font && s.justify === d.justify;
  return (
    <Sheet title="Text and theme" onClose={onClose} clear>
      <div className="grid gap-5 pb-2">
        <div role="radiogroup" aria-label="Theme" className="grid grid-cols-4 gap-2">
          {THEMES.map((t) => (
            <button key={t.value} type="button" role="radio" aria-checked={s.theme === t.value} onClick={() => setSettings({ theme: t.value })} className="text-[0.85rem]">
              <span className={`font-title mb-1 grid h-12 place-items-center rounded-xl border text-lg ${s.theme === t.value ? 'border-accent outline-2 outline-accent' : 'border-line'}`} style={{ background: t.paper, color: t.ink }}>
                {t.value === 'auto' ? '' : 'Aa'}
              </span>
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex items-center justify-between">
          <span>Text size</span>
          <span className="flex items-center rounded-full bg-raise">
            <IconButton label="Smaller text" disabled={s.size <= 13} onClick={() => size(-1)}>
              <Minus />
            </IconButton>
            <span className="w-9 text-center tabular-nums" aria-live="polite">
              {s.size}
            </span>
            <IconButton label="Larger text" disabled={s.size >= 34} onClick={() => size(1)}>
              <Plus />
            </IconButton>
          </span>
        </div>
        <Choice label="Font" value={s.font} onChange={(font) => setSettings({ font })} options={(Object.keys(FONTS) as Settings['font'][]).map((k) => ({ value: k, label: FONTS[k].label, style: { fontFamily: FONTS[k].css } }))} />
        <div>
          <Slider label="Line spacing" show={leading.toFixed(2)} value={leading} min={1.2} max={2.1} step={0.05} onChange={setLeading} />
          <Slider label="Side margins" show={String(margin)} value={margin} min={8} max={56} step={2} onChange={setMargin} />
        </div>
        <div>
          <p className="mb-2 text-[0.94rem]">Page turn</p>
          <Choice
            label="Page turn"
            value={s.turn}
            onChange={(turn) => setSettings({ turn })}
            options={[
              { value: 'slide', label: 'Slide' },
              { value: 'curl', label: 'Page curl' },
              { value: 'none', label: 'None' },
            ]}
          />
          {matchMedia('(prefers-reduced-motion: reduce)').matches && <p className="mt-2 text-[0.9rem] text-soft">Your device is set to reduce motion, so pages change without animation.</p>}
        </div>
        <label className="flex min-h-12 items-center justify-between">
          <span>Straight right edge</span>
          <input type="checkbox" role="switch" checked={s.justify} onChange={(e) => setSettings({ justify: e.target.checked })} className="size-6 accent-accent" />
        </label>
        {!standard && <Button onClick={() => setSettings({ size: d.size, leading: d.leading, margin: d.margin, font: d.font, justify: d.justify })}>Reset text to standard</Button>}
      </div>
    </Sheet>
  );
}
