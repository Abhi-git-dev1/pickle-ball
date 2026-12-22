import { ShotType } from '@shared/types';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxVolume = 0.78;
  private musicVolume = 0.28;
  private sfxMuted = false;
  private musicMuted = false;
  private musicInterval: number | null = null;
  private musicStep = 0;

  unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.sfxGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.sfxGain.connect(this.ctx.destination);
      this.musicGain.connect(this.ctx.destination);
      this.applyVolumes();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    this.startMusicLoop();
  }

  setVolumes(sfxVolume: number, musicVolume: number, sfxMuted: boolean, musicMuted: boolean): void {
    this.sfxVolume = sfxVolume;
    this.musicVolume = musicVolume;
    this.sfxMuted = sfxMuted;
    this.musicMuted = musicMuted;
    this.applyVolumes();
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.sfxGain || !this.musicGain) return;
    const now = this.ctx.currentTime;
    this.sfxGain.gain.setTargetAtTime(this.sfxMuted ? 0 : this.sfxVolume, now, 0.03);
    this.musicGain.gain.setTargetAtTime(this.musicMuted ? 0 : this.musicVolume * 0.42, now, 0.05);
  }

  playPaddleHit(shotType: ShotType = 'normal'): void {
    if (!this.ctx || !this.sfxGain || this.sfxMuted) return;
    const now = this.ctx.currentTime;

    // Classic hollow plastic pickleball "POP"
    const freqMap: Record<ShotType, number> = {
      normal: 580,
      serve: 520,
      power: 720,
      smash: 860,
      lob: 440,
      drop: 380,
    };
    const baseFreq = freqMap[shotType] ?? 560;
    const intensity = shotType === 'smash' ? 1.0 : shotType === 'power' ? 0.9 : shotType === 'drop' ? 0.55 : 0.72;

    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = shotType === 'smash' || shotType === 'power' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(baseFreq * (0.94 + Math.random() * 0.12), now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.36, now + 0.075);
    oscGain.gain.setValueAtTime(0.45 * intensity, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    osc.connect(oscGain);
    oscGain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.09);

    // Crisp transient click
    const click = this.ctx.createOscillator();
    const clickGain = this.ctx.createGain();
    click.type = 'square';
    click.frequency.setValueAtTime(baseFreq * 2.1, now);
    click.frequency.exponentialRampToValueAtTime(baseFreq * 0.8, now + 0.025);
    clickGain.gain.setValueAtTime(0.16 * intensity, now);
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
    click.connect(clickGain);
    clickGain.connect(this.sfxGain);
    click.start(now);
    click.stop(now + 0.035);
  }

  playBounce(speed = 6): void {
    if (!this.ctx || !this.sfxGain || this.sfxMuted) return;
    const now = this.ctx.currentTime;
    const amp = Math.min(0.42, Math.max(0.08, speed * 0.035));
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(290 + Math.random() * 30, now);
    osc.frequency.exponentialRampToValueAtTime(105, now + 0.06);
    gain.gain.setValueAtTime(amp, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  playNetHit(): void {
    if (!this.ctx || !this.sfxGain || this.sfxMuted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.exponentialRampToValueAtTime(65, now + 0.14);
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  playDash(): void {
    if (!this.ctx || !this.sfxGain || this.sfxMuted) return;
    const now = this.ctx.currentTime;
    const bufferSize = this.ctx.sampleRate * 0.14;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(650, now);
    filter.frequency.exponentialRampToValueAtTime(1900, now + 0.12);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    noise.start(now);
  }

  playPoint(wonPoint: boolean): void {
    if (!this.ctx || !this.sfxGain || this.sfxMuted) return;
    const now = this.ctx.currentTime;
    const notes = wonPoint ? [523.25, 659.25, 783.99] : [349.23, 311.13, 261.63];
    notes.forEach((freq, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = wonPoint ? 'triangle' : 'sine';
      const t = now + i * 0.08;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.22, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.25);
    });
  }

  playMatchEnd(victory: boolean): void {
    if (!this.ctx || !this.sfxGain || this.sfxMuted) return;
    const now = this.ctx.currentTime;
    const notes = victory
      ? [523.25, 659.25, 783.99, 1046.5]
      : [392.0, 349.23, 329.63, 261.63];
    notes.forEach((freq, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = victory ? 'triangle' : 'sawtooth';
      const t = now + i * 0.11;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(victory ? 0.25 : 0.1, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.48);
    });
  }

  playButtonClick(): void {
    if (!this.ctx || !this.sfxGain || this.sfxMuted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.045);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  private startMusicLoop(): void {
    if (this.musicInterval !== null) return;
    // Upbeat sunny coastal-arcade chord groove (118 BPM eighth-note pulse)
    const chords = [
      [261.63, 329.63, 392.0], // C
      [220.0, 261.63, 329.63], // Am
      [174.61, 220.0, 261.63], // F
      [196.0, 246.94, 293.66], // G
    ];
    this.musicInterval = window.setInterval(() => {
      if (!this.ctx || !this.musicGain || this.musicMuted || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const step = this.musicStep % 16;
      const chordIdx = Math.floor(this.musicStep / 8) % chords.length;
      const chord = chords[chordIdx];

      // Soft marimba-style arpeggio
      const arpFreq = chord[step % chord.length] * (step % 4 === 2 ? 2 : 1);
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(arpFreq, now);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(gain);
      gain.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 0.24);

      // Bass thump on beats 0 and 4
      if (step % 4 === 0) {
        const bass = this.ctx.createOscillator();
        const bgain = this.ctx.createGain();
        bass.type = 'triangle';
        bass.frequency.setValueAtTime(chord[0] * 0.5, now);
        bgain.gain.setValueAtTime(0.14, now);
        bgain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
        bass.connect(bgain);
        bgain.connect(this.musicGain);
        bass.start(now);
        bass.stop(now + 0.32);
      }

      this.musicStep += 1;
    }, 254);
  }

  dispose(): void {
    if (this.musicInterval !== null) {
      clearInterval(this.musicInterval);
      this.musicInterval = null;
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
