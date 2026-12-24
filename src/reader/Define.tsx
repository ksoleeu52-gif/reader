import { useEffect, useState } from 'react';
import { define, DICT_BYTES, dictionaryReady, installDictionary, type Sense } from '../lib/dictionary.ts';
import { Button } from '../ui/kit.tsx';

export function Define({ word }: { word: string }) {
  const [state, setState] = useState<'checking' | 'missing' | 'loading' | 'ready'>('checking');
  const [fraction, setFraction] = useState(0);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ word: string; senses: Sense[] } | null>(null);
  const look = async () => {
    setResult(await define(word));
    setState('ready');
  };
  useEffect(() => {
    dictionaryReady().then((ok) => (ok ? look() : setState('missing')));
  }, [word]);

  if (state === 'checking') return <p className="min-h-24" />;
  if (state === 'missing' || state === 'loading')
    return (
      <div className="pb-2">
        <p>Definitions come from a dictionary kept on this device, so the words you look up stay private. It is a one-time download of {(DICT_BYTES / 1e6).toFixed(1)} MB.</p>
        {error && <p className="mt-3 text-warn">{error}</p>}
        <Button
          kind="main"
          className="mt-5 w-full"
          disabled={state === 'loading'}
          onClick={async () => {
            setState('loading');
            setError('');
            try {
              await installDictionary(setFraction);
              await look();
            } catch {
              setError('The download did not finish. Check your connection and try again.');
              setState('missing');
            }
          }}
        >
          {state === 'loading' ? `Downloading ${Math.round(fraction * 100)}%` : 'Download dictionary'}
        </Button>
      </div>
    );
  if (!result) return <p className="pb-4">No definition found. Names, very common words like “the”, and invented words are not in this dictionary.</p>;
  let last = '';
  return (
    <div className="pb-2">
      {result.word !== word.toLowerCase() && <p className="mb-1 text-soft">From “{result.word}”</p>}
      {result.senses.map((s, i) => {
        const head = s.pos !== last;
        last = s.pos;
        return (
          <div key={i}>
            {head && <h3 className="mb-1 mt-3 text-[0.9rem] font-semibold text-accent">{s.pos}</h3>}
            <p className="mb-2 leading-snug">
              {s.text}
              {s.example && <span className="font-title block text-[0.94rem] italic text-soft">{s.example}</span>}
            </p>
          </div>
        );
      })}
    </div>
  );
}
