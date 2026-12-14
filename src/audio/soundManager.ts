import type { PlatformAdapter } from '../platform/types';

export class SoundManager {
  private ctx: AudioContext | null = null;
  private sfxEnabled = true;
  private bgmEnabled = true;
  private bgmTimer: number | null = null;
  private bgmStep = 0;

  constructor(private readonly platform: PlatformAdapter) {}

  setPreferences(sfx: boolean, bgm: boolean): void {
    this.sfxEnabled = sfx;
    this.bgmEnabled = bgm;
    if (!bgm) {
      this.stopBgm();
    } else {
      this.startBgm();
    }
  }

  unlock(): void {
    if (!this.ctx) {
      this.ctx = this.platform.createAudioContext();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.bgmEnabled && this.bgmTimer === null) {
      this.startBgm();
    }
  }

  pause(): void {
    this.stopBgm();
    if (this.ctx && this.ctx.state === 'running') {
      this.ctx.suspend?.().catch?.(() => {});
    }
  }

  resume(): void {
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume?.().catch?.(() => {});
    }
    if (this.bgmEnabled) {
      this.startBgm();
    }
  }

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType = 'sine',
    volume = 0.14,
    delaySec = 0,
    endFreq?: number
  ): void {
    if (!this.sfxEnabled) return;
    if (!this.ctx) {
      this.ctx = this.platform.createAudioContext();
    }
    const ctx = this.ctx;
    if (!ctx) return;

    try {
      const now = ctx.currentTime + delaySec;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== undefined) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + durationSec);
      }

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + durationSec + 0.02);
    } catch {
      // Ignore audio failures on restricted devices
    }
  }

  playTap(): void {
    this.playTone(540, 0.06, 'triangle', 0.12, 0, 420);
  }

  playSelect(): void {
    this.playTone(480, 0.07, 'sine', 0.12, 0, 620);
    this.playTone(680, 0.08, 'triangle', 0.1, 0.045, 760);
  }

  playDrive(): void {
    this.playTone(260, 0.14, 'triangle', 0.09, 0, 390);
  }

  playPark(): void {
    this.playTone(360, 0.07, 'sine', 0.12, 0, 520);
    this.playTone(580, 0.08, 'sine', 0.1, 0.04, 480);
  }

  playReveal(): void {
    this.playTone(660, 0.09, 'sine', 0.11, 0);
    this.playTone(880, 0.12, 'triangle', 0.12, 0.06);
    this.playTone(1174, 0.16, 'sine', 0.1, 0.12);
  }

  playLaneComplete(): void {
    // 萌趣汽车双音鸣笛 + 大三和弦欢呼
    this.playTone(523.25, 0.11, 'triangle', 0.13, 0);
    this.playTone(659.25, 0.11, 'triangle', 0.13, 0.08);
    this.playTone(783.99, 0.15, 'triangle', 0.14, 0.16);
    this.playTone(1046.5, 0.25, 'sine', 0.14, 0.24);
  }

  playWin(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5, 987.77, 1046.5];
    const times = [0, 0.09, 0.18, 0.28, 0.42, 0.52];
    notes.forEach((n, idx) => {
      this.playTone(n, idx === notes.length - 1 ? 0.34 : 0.13, 'triangle', 0.14, times[idx]);
    });
  }

  playError(): void {
    this.playTone(220, 0.1, 'sawtooth', 0.07, 0, 175);
    this.playTone(180, 0.12, 'sawtooth', 0.07, 0.09, 140);
  }

  playReward(): void {
    this.playTone(987.77, 0.07, 'sine', 0.12, 0);
    this.playTone(1318.5, 0.16, 'sine', 0.12, 0.06);
  }

  private startBgm(): void {
    if (!this.bgmEnabled || this.bgmTimer !== null) return;
    if (typeof setInterval === 'undefined') return;

    // 轻快五声音阶八音盒循环（极轻音量避免烦躁）
    const melody = [523.25, 659.25, 783.99, 659.25, 587.33, 698.46, 880, 698.46];
    this.bgmTimer = setInterval(() => {
      if (!this.bgmEnabled || !this.ctx || this.ctx.state !== 'running') return;
      const note = melody[this.bgmStep % melody.length];
      this.bgmStep += 1;
      try {
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(note, now);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.025, now + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.3);
      } catch {
        // Ignore
      }
    }, 460) as unknown as number;
  }

  private stopBgm(): void {
    if (this.bgmTimer !== null) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }
}
