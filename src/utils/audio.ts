export type AmbientMode = 'rain' | 'breeze' | 'chime';

type UiSoundKind = 'click' | 'pageTurn' | 'chime';

interface NavigatorWithAudioSession extends Navigator {
  audioSession?: {
    type?: string;
  };
}

function isLikelyIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/iPad|iPhone|iPod/i.test(ua)) return true;
  // iPadOS 13+ reports Macintosh with multi-touch
  return /Macintosh/i.test(ua) && typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 1;
}

function encodeMonoWavUrl(samples: Float32Array, sampleRate: number): string {
  const dataBytes = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `data:audio/wav;base64,${btoa(binary)}`;
}

function buildUiSoundWavUrl(kind: UiSoundKind): string {
  const sampleRate = 22050;

  if (kind === 'click') {
    const duration = 0.065;
    const len = Math.floor(sampleRate * duration);
    const out = new Float32Array(len);
    let phase = 0;
    let phase2 = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sampleRate;
      const progress = t / duration;
      const freq = 740 * Math.pow(1040 / 740, Math.min(1, t / 0.045));
      phase += (2 * Math.PI * freq) / sampleRate;
      phase2 += (2 * Math.PI * freq * 2) / sampleRate;
      const attack = Math.min(1, t / 0.005);
      const decay = Math.exp(-progress * 5.2);
      const tailFade = i > len - 60 ? (len - i) / 60 : 1;
      const wave = Math.sin(phase) * 0.85 + Math.sin(phase2) * 0.15;
      out[i] = wave * attack * decay * tailFade * 0.28;
    }
    return encodeMonoWavUrl(out, sampleRate);
  }

  if (kind === 'pageTurn') {
    const duration = 0.21;
    const len = Math.floor(sampleRate * duration);
    const out = new Float32Array(len);
    const notes = [
      { freq: 523.25, start: 0, dur: 0.095, amp: 0.22 },
      { freq: 659.25, start: 0.055, dur: 0.145, amp: 0.2 },
    ];
    for (const n of notes) {
      const startIdx = Math.floor(n.start * sampleRate);
      const noteLen = Math.floor(n.dur * sampleRate);
      let phase = 0;
      for (let j = 0; j < noteLen && startIdx + j < len; j++) {
        const t = j / sampleRate;
        const p = t / n.dur;
        const freq = n.freq * (1 + 0.04 * p);
        phase += (2 * Math.PI * freq) / sampleRate;
        const attack = Math.min(1, t / 0.009);
        const decay = Math.exp(-p * 4.4);
        const tri = (2 / Math.PI) * Math.asin(Math.sin(phase));
        const tone = tri * 0.55 + Math.sin(phase) * 0.45;
        out[startIdx + j] += tone * attack * decay * n.amp;
      }
    }
    return encodeMonoWavUrl(out, sampleRate);
  }

  // chime
  const duration = 0.27;
  const len = Math.floor(sampleRate * duration);
  const out = new Float32Array(len);
  const notes = [
    { freq: 620, start: 0, dur: 0.16, amp: 0.22 },
    { freq: 780, start: 0.08, dur: 0.18, amp: 0.2 },
  ];
  for (const n of notes) {
    const startIdx = Math.floor(n.start * sampleRate);
    const noteLen = Math.floor(n.dur * sampleRate);
    let phase = 0;
    for (let j = 0; j < noteLen && startIdx + j < len; j++) {
      const t = j / sampleRate;
      const p = t / n.dur;
      const freq = n.freq * (1 + 0.2 * p);
      phase += (2 * Math.PI * freq) / sampleRate;
      const attack = Math.min(1, t / 0.008);
      const decay = Math.exp(-p * 4.2);
      out[startIdx + j] += Math.sin(phase) * attack * decay * n.amp;
    }
  }
  return encodeMonoWavUrl(out, sampleRate);
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private ambientInterval: number | null = null;
  private activeNodes: AudioNode[] = [];
  private activeSources: AudioScheduledSourceNode[] = [];
  private masterAmbientGain: GainNode | null = null;
  private lastUiSoundAt = 0;
  private htmlPools: Partial<Record<UiSoundKind, HTMLAudioElement[]>> = {};
  private htmlPoolIdx: Record<UiSoundKind, number> = { click: 0, pageTurn: 0, chime: 0 };
  private audioSessionConfigured = false;
  public ambientMode: AmbientMode | null = null;

  private configureAudioSession(): void {
    if (this.audioSessionConfigured || typeof navigator === 'undefined') return;
    this.audioSessionConfigured = true;
    try {
      const nav = navigator as NavigatorWithAudioSession;
      if (nav.audioSession && 'type' in nav.audioSession) {
        // Routes Web Audio through Media volume on iOS 17+ Safari even if hardware mute switch is on
        nav.audioSession.type = 'playback';
      }
    } catch {
      // Unsupported browser
    }
  }

  private getHtmlAudioPool(kind: UiSoundKind): HTMLAudioElement[] {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return [];
    const existing = this.htmlPools[kind];
    if (existing) return existing;

    const url = buildUiSoundWavUrl(kind);
    const poolSize = kind === 'click' ? 3 : 2;
    const pool: HTMLAudioElement[] = [];
    for (let i = 0; i < poolSize; i++) {
      const el = new Audio(url);
      el.preload = 'auto';
      el.volume = 1;
      el.setAttribute('playsinline', 'true');
      (el as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;
      pool.push(el);
    }
    this.htmlPools[kind] = pool;
    return pool;
  }

  private playHtmlWav(kind: UiSoundKind): boolean {
    try {
      const pool = this.getHtmlAudioPool(kind);
      if (pool.length === 0) return false;
      const idx = this.htmlPoolIdx[kind] % pool.length;
      this.htmlPoolIdx[kind] = idx + 1;
      const el = pool[idx];
      try {
        el.currentTime = 0;
      } catch {
        // Ignore seek error before metadata loads
      }
      const p = el.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {});
      }
      return true;
    } catch {
      return false;
    }
  }

  private ensureCtx(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    this.configureAudioSession();
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state !== 'running') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private runWithRunningCtx(fn: (ctx: AudioContext) => void, onFallback?: () => void): void {
    const ctx = this.ensureCtx();
    if (!ctx) {
      onFallback?.();
      return;
    }
    if (ctx.state === 'running') {
      fn(ctx);
      return;
    }
    ctx
      .resume()
      .then(() => {
        if (ctx.state === 'running') {
          fn(ctx);
        } else {
          onFallback?.();
        }
      })
      .catch(() => {
        onFallback?.();
      });
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    this.configureAudioSession();
    try {
      const ctx = this.ensureCtx();
      if (ctx) {
        if (ctx.state !== 'running') {
          ctx.resume().catch(() => {});
        }
        // Play a 1-sample silent buffer to unlock iOS/Android WebKit audio pipeline on first touch
        const buf = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(ctx.destination);
        src.start(0);
      }
    } catch {
      // Ignore unlock errors
    }

    // Pre-build HTMLAudio WAV pool for iOS so click/page-turn playback is instant on tap
    if (isLikelyIosDevice()) {
      this.getHtmlAudioPool('click');
      this.getHtmlAudioPool('pageTurn');
    }
  }

  private createPinkNoiseBuffer(ctx: AudioContext, durationSec = 6, warmth = 0.6): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * durationSec);
    const buffer = ctx.createBuffer(2, length, sampleRate);

    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      let brown = 0;

      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.969 * b2 + white * 0.153852;
        b3 = 0.8665 * b3 + white * 0.3104856;
        b4 = 0.55 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.016898;
        const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.055;
        b6 = white * 0.115926;

        brown = (brown + 0.02 * white) / 1.02;
        data[i] = pink * (1 - warmth) + brown * warmth * 1.4;
      }

      // Crossfade edges for seamless looping without audible clicks
      const fadeSamples = Math.min(Math.floor(sampleRate * 0.25), Math.floor(length / 4));
      for (let i = 0; i < fadeSamples; i++) {
        const ratio = i / fadeSamples;
        const tailIdx = length - fadeSamples + i;
        const blended = data[i] * ratio + data[tailIdx] * (1 - ratio);
        data[i] = blended;
        data[tailIdx] = blended;
      }
    }

    return buffer;
  }

  public playTone(
    soundEnabled: boolean,
    freq = 520,
    type: OscillatorType = 'sine',
    duration = 0.14,
    gainVal = 0.11
  ): void {
    if (!soundEnabled) return;
    try {
      this.lastUiSoundAt = performance.now();
      this.runWithRunningCtx((ctx) => {
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.25, now + duration);
        gain.gain.setValueAtTime(Math.max(0.001, gainVal), now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + duration + 0.01);
      });
    } catch {
      // Ignore audio errors if blocked by browser autoplay policy
    }
  }

  public playChime(soundEnabled: boolean): void {
    if (!soundEnabled) return;
    this.lastUiSoundAt = performance.now();
    if (isLikelyIosDevice()) {
      this.playHtmlWav('chime');
      return;
    }
    try {
      const ctx = this.ensureCtx();
      if (!ctx) {
        this.playHtmlWav('chime');
        return;
      }
      this.runWithRunningCtx((runningCtx) => {
        const now = runningCtx.currentTime;
        const notes = [
          { freq: 620, delay: 0, dur: 0.16, peak: 0.13, type: 'triangle' as OscillatorType },
          { freq: 780, delay: 0.08, dur: 0.18, peak: 0.12, type: 'sine' as OscillatorType },
        ];
        for (const n of notes) {
          const osc = runningCtx.createOscillator();
          const gain = runningCtx.createGain();
          osc.type = n.type;
          osc.frequency.setValueAtTime(n.freq, now + n.delay);
          osc.frequency.exponentialRampToValueAtTime(n.freq * 1.2, now + n.delay + n.dur);
          gain.gain.setValueAtTime(0.0001, now + n.delay);
          gain.gain.linearRampToValueAtTime(n.peak, now + n.delay + 0.008);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + n.delay + n.dur);
          osc.connect(gain);
          gain.connect(runningCtx.destination);
          osc.start(now + n.delay);
          osc.stop(now + n.delay + n.dur + 0.01);
        }
      }, () => {
        this.playHtmlWav('chime');
      });
    } catch {
      this.playHtmlWav('chime');
    }
  }

  public playClick(soundEnabled: boolean, force = false): void {
    if (!soundEnabled) return;
    const nowMs = performance.now();
    if (!force && nowMs - this.lastUiSoundAt < 110) return;
    this.lastUiSoundAt = nowMs;

    // On iPhone/iPad (Safari, Chrome iOS, LINE iOS), HTMLAudio WAV routes via Media volume
    // so clicks are audible even when the hardware silent switch is toggled on.
    if (isLikelyIosDevice()) {
      this.playHtmlWav('click');
      return;
    }

    try {
      const ctx = this.ensureCtx();
      if (!ctx) {
        this.playHtmlWav('click');
        return;
      }
      this.runWithRunningCtx((runningCtx) => {
        const now = runningCtx.currentTime;
        const osc = runningCtx.createOscillator();
        const osc2 = runningCtx.createOscillator();
        const gain = runningCtx.createGain();
        const gain2 = runningCtx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(740, now);
        osc.frequency.exponentialRampToValueAtTime(1040, now + 0.045);

        osc2.type = 'triangle';
        osc2.frequency.setValueAtTime(1480, now);
        osc2.frequency.exponentialRampToValueAtTime(1880, now + 0.035);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.16, now + 0.005);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.062);

        gain2.gain.setValueAtTime(0.0001, now);
        gain2.gain.linearRampToValueAtTime(0.03, now + 0.004);
        gain2.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);

        osc.connect(gain);
        osc2.connect(gain2);
        gain.connect(runningCtx.destination);
        gain2.connect(runningCtx.destination);

        osc.start(now);
        osc2.start(now);
        osc.stop(now + 0.068);
        osc2.stop(now + 0.046);
      }, () => {
        this.playHtmlWav('click');
      });
    } catch {
      this.playHtmlWav('click');
    }
  }

  public playPageTurn(soundEnabled: boolean): void {
    if (!soundEnabled) return;
    this.lastUiSoundAt = performance.now();

    if (isLikelyIosDevice()) {
      this.playHtmlWav('pageTurn');
      return;
    }

    try {
      const ctx = this.ensureCtx();
      if (!ctx) {
        this.playHtmlWav('pageTurn');
        return;
      }
      this.runWithRunningCtx((runningCtx) => {
        const now = runningCtx.currentTime;
        const notes = [
          { freq: 523.25, delay: 0, dur: 0.095, peak: 0.14 },
          { freq: 659.25, delay: 0.055, dur: 0.14, peak: 0.13 },
        ];
        for (const n of notes) {
          const osc = runningCtx.createOscillator();
          const gain = runningCtx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(n.freq, now + n.delay);
          osc.frequency.exponentialRampToValueAtTime(n.freq * 1.04, now + n.delay + n.dur);

          gain.gain.setValueAtTime(0.0001, now + n.delay);
          gain.gain.linearRampToValueAtTime(n.peak, now + n.delay + 0.01);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + n.delay + n.dur);

          osc.connect(gain);
          gain.connect(runningCtx.destination);
          osc.start(now + n.delay);
          osc.stop(now + n.delay + n.dur + 0.012);
        }
      }, () => {
        this.playHtmlWav('pageTurn');
      });
    } catch {
      this.playHtmlWav('pageTurn');
    }
  }

  private playSoftRainDrop(ctx: AudioContext, dest: AudioNode): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const pan = ctx.createStereoPanner();
    const baseFreq = 380 + Math.random() * 520;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.72, now + 0.12);

    const peak = 0.008 + Math.random() * 0.012;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);

    pan.pan.setValueAtTime(Math.random() * 1.4 - 0.7, now);

    osc.connect(gain);
    gain.connect(pan);
    pan.connect(dest);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  private playMeditationBowl(ctx: AudioContext, dest: AudioNode, rootFreq = 256): void {
    const now = ctx.currentTime;
    const partials = [
      { mult: 1, amp: 0.026, dur: 6.2 },
      { mult: 2.756, amp: 0.007, dur: 3.4 },
    ];
    for (const p of partials) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(rootFreq * p.mult, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(p.amp, now + 0.35);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + p.dur);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + p.dur + 0.05);
    }
  }

  public startAmbient(mode: AmbientMode): void {
    this.stopAmbient();
    this.ambientMode = mode;

    try {
      const ctx = this.ensureCtx();
      if (!ctx) return;
      const now = ctx.currentTime;

      const master = ctx.createGain();
      master.gain.setValueAtTime(0.001, now);
      master.gain.linearRampToValueAtTime(1, now + 1.8);
      master.connect(ctx.destination);
      this.masterAmbientGain = master;
      this.activeNodes.push(master);

      if (mode === 'rain') {
        // Realistic continuous rainfall bed (warm brown+pink rain + gentle leaf patter + subtle drops)
        const noiseSrc = ctx.createBufferSource();
        noiseSrc.buffer = this.createPinkNoiseBuffer(ctx, 6, 0.58);
        noiseSrc.loop = true;

        const rainLowpass = ctx.createBiquadFilter();
        rainLowpass.type = 'lowpass';
        rainLowpass.frequency.setValueAtTime(1150, now);
        rainLowpass.Q.setValueAtTime(0.5, now);

        const rainHighpass = ctx.createBiquadFilter();
        rainHighpass.type = 'highpass';
        rainHighpass.frequency.setValueAtTime(95, now);

        const bedGain = ctx.createGain();
        bedGain.gain.setValueAtTime(0.32, now);

        // Gentle slow lullaby swell so rainfall feels organic and deeply sleep-inducing
        const swellLfo = ctx.createOscillator();
        const swellDepth = ctx.createGain();
        swellLfo.type = 'sine';
        swellLfo.frequency.setValueAtTime(0.06, now);
        swellDepth.gain.setValueAtTime(0.045, now);
        swellLfo.connect(swellDepth);
        swellDepth.connect(bedGain.gain);

        // Soft distant warm thunder/patter body
        const deepSrc = ctx.createBufferSource();
        deepSrc.buffer = this.createPinkNoiseBuffer(ctx, 5, 0.88);
        deepSrc.loop = true;

        const deepFilter = ctx.createBiquadFilter();
        deepFilter.type = 'lowpass';
        deepFilter.frequency.setValueAtTime(340, now);

        const deepGain = ctx.createGain();
        deepGain.gain.setValueAtTime(0.18, now);

        noiseSrc.connect(rainHighpass);
        rainHighpass.connect(rainLowpass);
        rainLowpass.connect(bedGain);
        bedGain.connect(master);

        deepSrc.connect(deepFilter);
        deepFilter.connect(deepGain);
        deepGain.connect(master);

        noiseSrc.start(now);
        deepSrc.start(now);
        swellLfo.start(now);

        this.activeSources.push(noiseSrc, deepSrc, swellLfo);
        this.activeNodes.push(rainLowpass, rainHighpass, bedGain, swellDepth, deepFilter, deepGain);

        this.ambientInterval = window.setInterval(() => {
          try {
            if (!this.ctx || !this.masterAmbientGain) return;
            if (Math.random() < 0.72) {
              this.playSoftRainDrop(this.ctx, this.masterAmbientGain);
            }
          } catch {
            // Ignore audio scheduling error
          }
        }, 280);
      } else if (mode === 'breeze') {
        // 5-10 min forest meditation soundscape: breath-paced wind swell + warm harmonic drone + soft bowls
        const breezeSrc = ctx.createBufferSource();
        breezeSrc.buffer = this.createPinkNoiseBuffer(ctx, 7, 0.72);
        breezeSrc.loop = true;

        const breezeFilter = ctx.createBiquadFilter();
        breezeFilter.type = 'bandpass';
        breezeFilter.frequency.setValueAtTime(360, now);
        breezeFilter.Q.setValueAtTime(0.95, now);

        const breezeGain = ctx.createGain();
        breezeGain.gain.setValueAtTime(0.24, now);

        // Breath-paced LFO (~10s breathing wave) moving filter and air flow softly
        const breathLfo = ctx.createOscillator();
        breathLfo.type = 'sine';
        breathLfo.frequency.setValueAtTime(0.095, now);
        const filterSwing = ctx.createGain();
        filterSwing.gain.setValueAtTime(140, now);
        const gainSwing = ctx.createGain();
        gainSwing.gain.setValueAtTime(0.075, now);

        breathLfo.connect(filterSwing);
        filterSwing.connect(breezeFilter.frequency);
        breathLfo.connect(gainSwing);
        gainSwing.connect(breezeGain.gain);

        // Warm 432Hz-adjacent grounding meditation pad (174Hz + 261.63Hz)
        const padLow = ctx.createOscillator();
        const padFifth = ctx.createOscillator();
        const padFilter = ctx.createBiquadFilter();
        const padGain = ctx.createGain();

        padLow.type = 'sine';
        padLow.frequency.setValueAtTime(174, now);
        padFifth.type = 'triangle';
        padFifth.frequency.setValueAtTime(261.63, now);

        padFilter.type = 'lowpass';
        padFilter.frequency.setValueAtTime(420, now);
        padGain.gain.setValueAtTime(0.022, now);

        breezeSrc.connect(breezeFilter);
        breezeFilter.connect(breezeGain);
        breezeGain.connect(master);

        padLow.connect(padFilter);
        padFifth.connect(padFilter);
        padFilter.connect(padGain);
        padGain.connect(master);

        breezeSrc.start(now);
        breathLfo.start(now);
        padLow.start(now);
        padFifth.start(now);

        this.activeSources.push(breezeSrc, breathLfo, padLow, padFifth);
        this.activeNodes.push(breezeFilter, breezeGain, filterSwing, gainSwing, padFilter, padGain);

        const scaleNotes = [256, 288, 341.3, 384];
        let bowlStep = 0;
        this.playMeditationBowl(ctx, master, scaleNotes[0]);
        this.ambientInterval = window.setInterval(() => {
          try {
            if (!this.ctx || !this.masterAmbientGain) return;
            bowlStep = (bowlStep + 1) % scaleNotes.length;
            this.playMeditationBowl(this.ctx, this.masterAmbientGain, scaleNotes[bowlStep]);
          } catch {
            // Ignore audio scheduling error
          }
        }, 7200);
      } else {
        const triggerChime = () => {
          if (!this.ctx || !this.masterAmbientGain) return;
          this.playMeditationBowl(this.ctx, this.masterAmbientGain, 528);
        };
        triggerChime();
        this.ambientInterval = window.setInterval(triggerChime, 5200);
      }
    } catch {
      // Ignore audio errors
    }
  }

  public stopAmbient(): void {
    if (this.ambientInterval !== null) {
      window.clearInterval(this.ambientInterval);
      this.ambientInterval = null;
    }

    for (const src of this.activeSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already stopped source
      }
    }
    this.activeSources = [];

    for (const node of this.activeNodes) {
      try {
        node.disconnect();
      } catch {
        // Ignore already disconnected node
      }
    }
    this.activeNodes = [];
    this.masterAmbientGain = null;
    this.ambientMode = null;
  }
}

export const soundEngine = new SoundEngine();
