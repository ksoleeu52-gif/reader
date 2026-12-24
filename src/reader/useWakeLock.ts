import { useEffect } from 'react';

const IDLE = 10 * 60_000;
/** Keeps the screen on while reading, and lets it sleep after ten minutes without a touch. */
export function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let timer = 0;
    let asking = false;
    let gone = false;
    const release = () => {
      lock?.release().catch(() => {});
      lock = null;
    };
    const hold = async () => {
      clearTimeout(timer);
      timer = window.setTimeout(release, IDLE);
      if ((lock && !lock.released) || asking || document.hidden || !navigator.wakeLock) return;
      asking = true;
      lock = await navigator.wakeLock.request('screen').catch(() => null);
      asking = false;
      if (gone) release();
    };
    hold();
    addEventListener('pointerdown', hold);
    addEventListener('keydown', hold);
    document.addEventListener('visibilitychange', hold);
    return () => {
      gone = true;
      removeEventListener('pointerdown', hold);
      removeEventListener('keydown', hold);
      document.removeEventListener('visibilitychange', hold);
      clearTimeout(timer);
      release();
    };
  }, []);
}
