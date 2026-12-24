import { aborted, type Utterance, type VoiceInfo, type VoiceProvider } from './provider.ts';

/** The voice built into the browser. Starts at once and needs no download. */
export class BasicProvider implements VoiceProvider {
  readonly id = 'basic';
  private voice = '';
  private rate = 1;
  private current: { u: Utterance; ok(): void; fail(e: Error): void; progress(f: number): void; token: number } | null = null;
  private token = 0;
  private paused = false;

  static get supported() {
    return 'speechSynthesis' in window;
  }
  private async list(): Promise<SpeechSynthesisVoice[]> {
    if (!BasicProvider.supported) return [];
    const now = speechSynthesis.getVoices();
    if (now.length) return now;
    // Chrome fills the list a moment after the page loads.
    return new Promise((ok) => {
      const done = () => ok(speechSynthesis.getVoices());
      speechSynthesis.addEventListener('voiceschanged', done, { once: true });
      setTimeout(done, 1200);
    });
  }
  async voices(): Promise<VoiceInfo[]> {
    const region = new Intl.DisplayNames(['en'], { type: 'region' });
    const seen = new Set<string>();
    return (await this.list())
      .filter((v) => /^en\b/i.test(v.lang))
      .filter((v) => !seen.has(v.voiceURI) && seen.add(v.voiceURI))
      .map((v) => {
        const code = v.lang.split(/[-_]/)[1];
        let place = '';
        try {
          place = code ? (region.of(code.toUpperCase()) ?? '') : '';
        } catch {
          /* unusual region code */
        }
        return { id: v.voiceURI, name: v.name.replace(/^(?:Microsoft|Google)\s+/, '').replace(/\s+-\s+English.*$/, ''), detail: [place, v.localService ? '' : 'needs internet'].filter(Boolean).join(', ') };
      });
  }
  async ready() {
    return BasicProvider.supported;
  }
  async prepare() {
    if (!BasicProvider.supported) throw new Error('This browser has no built-in voice.');
    await this.list();
  }
  prefetch() {}
  setVoice(id: string) {
    this.voice = id;
  }
  setRate(rate: number) {
    if (rate === this.rate) return;
    this.rate = rate;
    if (this.current && !this.paused) this.start();
  }
  speak(u: Utterance, progress: (f: number) => void) {
    this.stop();
    this.paused = false;
    return new Promise<void>((ok, fail) => {
      this.current = { u, ok, fail, progress, token: 0 };
      this.start();
    });
  }
  private start() {
    const c = this.current!;
    c.token = ++this.token;
    const mine = c.token;
    speechSynthesis.cancel();
    const s = new SpeechSynthesisUtterance(c.u.text);
    const v = speechSynthesis.getVoices().find((x) => x.voiceURI === this.voice);
    if (v) s.voice = v;
    s.lang = v?.lang ?? 'en-GB';
    s.rate = this.rate;
    s.onboundary = (e) => mine === this.token && c.progress(e.charIndex / c.u.text.length);
    s.onend = () => {
      if (mine !== this.token || this.current !== c) return;
      this.current = null;
      setTimeout(c.ok, (c.u.tail * 1000) / this.rate / 2);
    };
    s.onerror = (e) => {
      if (mine !== this.token || this.current !== c || e.error === 'interrupted' || e.error === 'canceled') return;
      this.current = null;
      c.fail(new Error('The built-in voice stopped working (' + e.error + ').'));
    };
    speechSynthesis.speak(s);
  }
  // Chrome on Android cannot pause mid-sentence, so pausing stops and resuming repeats the sentence.
  pause() {
    this.paused = true;
    this.token++;
    if (BasicProvider.supported) speechSynthesis.cancel();
  }
  resume() {
    this.paused = false;
    if (this.current) this.start();
  }
  stop() {
    const c = this.current;
    this.current = null;
    this.token++;
    if (BasicProvider.supported) speechSynthesis.cancel();
    c?.fail(aborted());
  }
}
