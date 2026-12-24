export interface Utterance {
  id: string;
  text: string;
  /** Pause after it, in seconds. */
  tail: number;
}
export interface VoiceInfo {
  id: string;
  name: string;
  detail: string;
  /** Short recorded sample shipped with the app, if there is one. */
  preview?: string;
}
export interface PrepareProgress {
  loaded: number;
  total: number;
  label: string;
}

/** Everything the player needs from a source of speech. New voices only have to implement this. */
export interface VoiceProvider {
  readonly id: 'natural' | 'basic';
  /** True when it keeps its place on pause; otherwise the sentence starts again. */
  voices(): Promise<VoiceInfo[]>;
  /** True when speech can start without a download. */
  ready(): Promise<boolean>;
  prepare(report?: (p: PrepareProgress) => void): Promise<void>;
  /** Hints at what comes next so it can be made ahead of time. */
  prefetch(next: Utterance[]): void;
  /** Speaks one utterance and resolves when it ends. Rejects with an AbortError if stopped. */
  speak(u: Utterance, onProgress: (fraction: number) => void): Promise<void>;
  pause(): void;
  resume(): void;
  stop(): void;
  setVoice(id: string): void;
  setRate(rate: number): void;
  /** Called when speech is being made more slowly than it is played. */
  onSlow?: () => void;
  /** Called when playback has to wait for speech, and again when it no longer does. */
  onWaiting?: (waiting: boolean) => void;
  /** Called when the system pauses or resumes sound, for example for a phone call. */
  onInterrupted?: (paused: boolean) => void;
}
export const aborted = () => new DOMException('Stopped', 'AbortError');
