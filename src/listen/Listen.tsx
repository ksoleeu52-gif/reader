import { useEffect, useRef, useState } from 'react';
import { setSettings, useSettings } from '../lib/settings.ts';
import type { Settings } from '../lib/types.ts';
import { BasicProvider } from '../speech/basic.ts';
import { chooseEngine, downloadBytes, hasWebGpu, NATURAL_VOICES, removeNaturalVoice } from '../speech/natural.ts';
import { player, usePlayer, type Sleep } from '../speech/player.ts';
import type { Engine } from '../speech/protocol.ts';
import type { VoiceInfo } from '../speech/provider.ts';
import { Close, Dots, Moon, Next, Pause, Play, Prev, Speaker } from '../ui/icons.tsx';
import { Button, Choice, IconButton, Sheet, Slider, toast } from '../ui/kit.tsx';

const mb = (n: number) => `${Math.round(n / 1e6)} MB`;
const speed = (r: number) => `${+r.toFixed(2)}x`;

/** Playback controls that take the place of the page footer while listening. */
export function MiniPlayer({ onMenu, onMore }: { onMenu(): void; onMore(): void }) {
  const s = usePlayer();
  const { rate } = useSettings();
  const busy = s.status === 'loading' || (s.waiting && s.status === 'playing');
  const p = s.progress;
  const message = s.error || (s.status === 'loading' ? (p && p.loaded < p.total ? `Loading voice ${Math.round((p.loaded / p.total) * 100)}%` : 'Starting the voice…') : busy ? 'Making speech…' : '');
  return (
    <div className="absolute inset-x-0 bottom-0 z-20 border-t border-line bg-paper pb-[env(safe-area-inset-bottom)]" role="group" aria-label="Playback">
      {message && (
        <p role="status" className={`absolute inset-x-4 bottom-full mb-2 rounded-xl bg-raise px-4 py-2 text-center text-[0.9rem] ${s.error ? 'text-warn' : ''}`}>
          {message}
        </p>
      )}
      <div className="mx-auto flex h-[3.4rem] max-w-md items-center justify-between px-2">
        <IconButton label="Show reading controls" onClick={onMenu}>
          <Dots />
        </IconButton>
        <IconButton label="Previous sentence" onClick={() => player.skip(-1)}>
          <Prev />
        </IconButton>
        <IconButton label={s.status === 'playing' ? 'Pause' : 'Play'} className="bg-accent text-on" disabled={s.status === 'loading'} onClick={player.toggle}>
          {s.status === 'playing' ? <Pause size={26} /> : <Play size={26} />}
        </IconButton>
        <IconButton label="Next sentence" onClick={() => player.skip(1)}>
          <Next />
        </IconButton>
        <button type="button" aria-label={`Speed ${speed(rate)}. Voice, speed and sleep timer`} onClick={onMore} className="flex min-h-12 min-w-12 items-center justify-center gap-1 rounded-full px-1 font-semibold tabular-nums">
          {s.sleep && <Moon size={16} />}
          {speed(rate)}
        </button>
      </div>
    </div>
  );
}

/** Shown when speech is made more slowly than it plays. */
export function SlowNotice() {
  const { rate, provider } = useSettings();
  if (provider !== 'natural') return null;
  const max = Math.floor(player.natural.speed * 0.92 * 20) / 20;
  return (
    <div role="alert" className="sheet absolute inset-x-3 bottom-[calc(4.2rem+env(safe-area-inset-bottom))] z-20 mx-auto max-w-md rounded-2xl border border-line bg-paper p-4 shadow-lg shadow-black/20">
      <p className="mb-3">This device is making the Natural voice more slowly than it plays, so there will be pauses. The Basic voice has none.</p>
      <div className="grid grid-cols-2 gap-2">
        <Button
          kind="main"
          onClick={() => {
            setSettings({ provider: 'basic' });
            player.refresh();
          }}
        >
          Use Basic
        </Button>
        {rate > 0.5 && max >= 0.7 && max < rate ? (
          <Button
            onClick={() => {
              player.setRate(max);
              player.dismissSlow();
            }}
          >
            Slow to {speed(max)}
          </Button>
        ) : (
          <Button onClick={() => player.dismissSlow()}>Keep Natural</Button>
        )}
      </div>
    </div>
  );
}

const clip = new Audio();
/** Plays a voice sample: a recording for Natural voices, live speech for the built-in ones. */
function preview(v: VoiceInfo, onEnd: () => void) {
  if (player.state.status === 'playing') player.pause();
  clip.pause();
  if (v.preview) {
    clip.src = v.preview;
    clip.onended = clip.onerror = onEnd;
    clip.play().catch(onEnd);
    return;
  }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance('The lamp was lit, the rain had settled in, and there was one chapter left to read.');
  const found = speechSynthesis.getVoices().find((x) => x.voiceURI === v.id);
  if (found) (u.voice = found), (u.lang = found.lang);
  u.onend = u.onerror = onEnd;
  speechSynthesis.speak(u);
}
function stopPreview() {
  clip.pause();
  if (BasicProvider.supported && player.state.status !== 'playing') speechSynthesis.cancel();
}

function VoiceList({ voices, value, onPick }: { voices: VoiceInfo[]; value: string; onPick(id: string): void }) {
  const [playing, setPlaying] = useState('');
  useEffect(() => stopPreview, []);
  return (
    <ul role="radiogroup" aria-label="Voice">
      {voices.map((v) => (
        <li key={v.id} className="flex items-center border-b border-line last:border-0">
          <button type="button" role="radio" aria-checked={v.id === value} onClick={() => onPick(v.id)} className="flex min-h-14 min-w-0 grow items-center gap-3 py-2 text-left">
            <span className={`grid size-5 shrink-0 place-items-center rounded-full border-2 ${v.id === value ? 'border-accent' : 'border-soft'}`}>{v.id === value && <span className="size-2.5 rounded-full bg-accent" />}</span>
            <span className="min-w-0">
              <span className="block truncate font-semibold">{v.name}</span>
              <span className="block truncate text-[0.9rem] text-soft">{v.detail}</span>
            </span>
          </button>
          <button
            type="button"
            aria-label={playing === v.id ? `Stop sample of ${v.name}` : `Hear ${v.name}`}
            className="flex min-h-12 items-center gap-1.5 rounded-full px-3 text-[0.94rem] text-accent"
            onClick={() => {
              if (playing === v.id) {
                stopPreview();
                return setPlaying('');
              }
              setPlaying(v.id);
              preview(v, () => setPlaying((p) => (p === v.id ? '' : p)));
            }}
          >
            {playing === v.id ? <Close size={18} /> : <Speaker size={20} />}
            {playing === v.id ? 'Stop' : 'Hear'}
          </button>
        </li>
      ))}
    </ul>
  );
}

const SLEEP = [
  { value: 'off', label: 'Off' },
  { value: '15', label: '15 min' },
  { value: '30', label: '30 min' },
  { value: '60', label: '1 hour' },
  { value: 'chapter', label: 'Chapter' },
] as const;
const sleepValue = (s: Sleep, minutes: string) => (!s ? 'off' : s.kind === 'chapter' ? 'chapter' : minutes);

export function ListenPanel({ onClose, onSetup }: { onClose(): void; onSetup(): void }) {
  const s = useSettings();
  const state = usePlayer();
  const [basic, setBasic] = useState<VoiceInfo[] | null>(null);
  const [ready, setReady] = useState<boolean | null>(null);
  const [minutes, setMinutes] = useState('30');
  const [advanced, setAdvanced] = useState(false);
  useEffect(() => {
    player.basic.voices().then(setBasic);
    player.natural.ready().then(setReady);
  }, [s.engine]);

  const setProvider = async (provider: Settings['provider']) => {
    setSettings({ provider });
    if (provider === 'natural' && !(await player.natural.ready())) return onSetup();
    player.refresh();
  };
  return (
    <Sheet title="Listening" onClose={onClose} tall>
      <Slider label="Speed" show={speed(s.rate)} value={s.rate} min={0.5} max={3} step={0.05} onChange={(v) => player.setRate(+v.toFixed(2))} />
      <div className="mb-6 grid grid-cols-5 gap-1.5">
        {[0.8, 1, 1.25, 1.5, 2].map((r) => (
          <button key={r} type="button" onClick={() => player.setRate(r)} className={`min-h-11 rounded-lg text-[0.94rem] tabular-nums ${s.rate === r ? 'bg-accent font-semibold text-on' : 'bg-raise'}`}>
            {speed(r)}
          </button>
        ))}
      </div>

      <h3 className="mb-2 font-semibold">Sleep timer</h3>
      <Choice
        label="Sleep timer"
        value={sleepValue(state.sleep, minutes)}
        options={[...SLEEP]}
        onChange={(v) => {
          if (v !== 'off' && v !== 'chapter') setMinutes(v);
          player.setSleep(v === 'off' ? null : v === 'chapter' ? { kind: 'chapter' } : { kind: 'minutes', at: Date.now() + +v * 60_000 });
        }}
      />
      {state.sleep && <p className="mt-2 text-[0.9rem] text-soft">{state.sleep.kind === 'chapter' ? 'Stops at the end of this chapter.' : `Stops at ${new Date(state.sleep.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.`}</p>}

      <h3 className="mb-2 mt-6 font-semibold">Voice</h3>
      <Choice
        label="Voice type"
        value={s.provider}
        onChange={setProvider}
        options={[
          { value: 'natural', label: 'Natural' },
          { value: 'basic', label: 'Basic' },
        ]}
      />
      <div className="mt-2">
        {s.provider === 'natural' ? (
          <>
            <VoiceList
              voices={NATURAL_VOICES}
              value={s.voice}
              onPick={(voice) => {
                setSettings({ voice });
                if (ready) player.refresh();
              }}
            />
            {ready === false && (
              <Button kind="main" className="mt-3 w-full" onClick={onSetup}>
                Set up the Natural voice
              </Button>
            )}
            {ready && (
              <>
                <button type="button" className="mt-2 min-h-12 font-semibold text-accent" aria-expanded={advanced} onClick={() => setAdvanced(!advanced)}>
                  Voice sounds wrong or slow?
                </button>
                {advanced && <EngineChoice onSetup={onSetup} onRemoved={() => setReady(false)} />}
              </>
            )}
          </>
        ) : basic?.length === 0 ? (
          <p className="py-4 text-soft">This browser has no English voice installed. On Android, add one in Settings under Text-to-speech.</p>
        ) : (
          <VoiceList
            voices={basic ?? []}
            value={s.basicVoice || basic?.[0]?.id || ''}
            onPick={(basicVoice) => {
              setSettings({ basicVoice });
              player.refresh();
            }}
          />
        )}
      </div>
      {state.status !== 'off' && (
        <Button
          kind="danger"
          className="mt-5 w-full"
          onClick={() => {
            player.close();
            onClose();
          }}
        >
          Stop listening
        </Button>
      )}
    </Sheet>
  );
}

function EngineChoice({ onSetup, onRemoved }: { onSetup(): void; onRemoved(): void }) {
  const s = useSettings();
  const [gpu, setGpu] = useState(false);
  const [now, setNow] = useState<Engine | null>(null);
  useEffect(() => {
    hasWebGpu().then(setGpu);
    chooseEngine().then(setNow);
  }, [s.engine]);
  const pick = async (engine: Engine) => {
    setSettings({ engine });
    const resume = player.state.status !== 'off';
    player.natural.dispose();
    if (!(await player.natural.ready())) onSetup();
    else if (resume) player.refresh();
  };
  const rows: { id: Engine; name: string; detail: string }[] = [
    ...(gpu ? [{ id: 'webgpu' as const, name: 'Graphics chip', detail: 'Usually fastest. Distorted on a few phones' }] : []),
    { id: 'wasm', name: 'Processor', detail: 'Same download, works everywhere, often slower' },
    { id: 'compact', name: 'Compact', detail: `Smaller ${mb(downloadBytes('compact'))} download, usually slowest` },
  ];
  return (
    <div className="rounded-xl bg-raise p-4">
      <p className="mb-2 text-[0.94rem]">Choose what makes the speech:</p>
      <div role="radiogroup" aria-label="Voice engine">
        {rows.map((r) => (
          <button key={r.id} type="button" role="radio" aria-checked={now === r.id} onClick={() => pick(r.id)} className="flex min-h-14 w-full items-center gap-3 text-left">
            <span className={`grid size-5 shrink-0 place-items-center rounded-full border-2 ${now === r.id ? 'border-accent' : 'border-soft'}`}>{now === r.id && <span className="size-2.5 rounded-full bg-accent" />}</span>
            <span>
              <span className="block font-semibold">{r.name}</span>
              <span className="block text-[0.9rem] text-soft">{r.detail}</span>
            </span>
          </button>
        ))}
      </div>
      <button
        type="button"
        className="mt-2 min-h-12 font-semibold text-warn"
        onClick={async () => {
          player.close();
          player.natural.dispose();
          await removeNaturalVoice();
          setSettings({ engine: 'auto' });
          onRemoved();
          toast({ text: 'The Natural voice was removed from this device.' });
        }}
      >
        Remove the downloaded voice
      </button>
    </div>
  );
}

/** Explains the one-time download before it starts, and shows its progress. */
export function VoiceSetup({ onClose, onReady }: { onClose(): void; onReady(): void }) {
  const [engine, setEngine] = useState<Engine | null>(null);
  const [progress, setProgress] = useState<{ loaded: number; total: number; label: string } | null>(null);
  const [error, setError] = useState('');
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    chooseEngine().then(setEngine);
    return () => void (live.current = false);
  }, []);
  const mobileData = (navigator as any).connection?.type === 'cellular';
  const start = async (e: Engine) => {
    if (e === 'compact') setSettings({ engine: 'compact' });
    setSettings({ provider: 'natural' });
    setEngine(e);
    setError('');
    setProgress({ loaded: 0, total: downloadBytes(e), label: 'Downloading the voice' });
    player.natural.unlock();
    try {
      await player.natural.prepare((p) => live.current && setProgress(p));
      if (live.current) onReady();
      else toast({ text: 'The Natural voice is ready.' });
    } catch (x) {
      if (!live.current) return;
      setError((x as Error).message);
      setProgress(null);
    }
  };
  if (progress) {
    const f = Math.min(1, progress.loaded / progress.total);
    return (
      <Sheet title="Getting the voice" onClose={onClose}>
        <p className="flex justify-between tabular-nums" role="status">
          <span>{progress.label}</span>
          {f < 1 && (
            <span className="text-soft">
              {mb(progress.loaded)} of {mb(progress.total)}
            </span>
          )}
        </p>
        <div className="my-3 h-1.5 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={Math.round(f * 100)}>
          <div className="h-full rounded-full bg-accent" style={{ width: `${f * 100}%` }} />
        </div>
        <p className="pb-2 text-[0.94rem] text-soft">You can close this and keep reading. Leave Reader open until it finishes.</p>
      </Sheet>
    );
  }
  return (
    <Sheet title="Set up the Natural voice" onClose={onClose}>
      {engine && (
        <>
          <p>
            Lewis, Adam and the other Natural voices are made on this device, so nothing you read is sent anywhere. They need one download of <strong>{mb(downloadBytes(engine))}</strong>, which then works offline.
          </p>
          <p className={`mt-3 ${mobileData ? 'font-semibold text-warn' : 'text-soft'}`}>{mobileData ? 'You are on mobile data. Wi-Fi is recommended.' : 'Use Wi-Fi if you can.'}</p>
          {error && <p className="mt-3 text-warn">{error}</p>}
          <div className="mt-5 grid gap-2">
            <Button kind="main" onClick={() => start(engine)}>
              {error ? 'Try again' : `Download ${mb(downloadBytes(engine))}`}
            </Button>
            <Button
              onClick={() => {
                setSettings({ provider: 'basic' });
                onReady();
              }}
            >
              Use the Basic voice instead
            </Button>
            {engine !== 'compact' && (
              <Button kind="plain" onClick={() => start('compact')}>
                Smaller download, {mb(downloadBytes('compact'))}, but slower
              </Button>
            )}
          </div>
        </>
      )}
    </Sheet>
  );
}
