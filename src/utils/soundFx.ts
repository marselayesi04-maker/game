class SoundFxEngine {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    type: OscillatorType = 'sine',
    gainPeak = 0.12
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + durationSec);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  playStar(isMega = false) {
    if (isMega) {
      this.playTone(660, 1180, 0.16, 'triangle', 0.14);
      setTimeout(() => this.playTone(880, 1480, 0.18, 'triangle', 0.12), 60);
    } else {
      this.playTone(540, 920, 0.12, 'triangle', 0.11);
    }
  }

  playDash() {
    this.playTone(260, 110, 0.15, 'sawtooth', 0.08);
  }

  playBump() {
    this.playTone(170, 68, 0.14, 'square', 0.11);
  }

  playPowerUp() {
    this.playTone(440, 880, 0.15, 'sine', 0.12);
    setTimeout(() => this.playTone(660, 1320, 0.16, 'sine', 0.1), 70);
  }

  playBombPass() {
    this.playTone(480, 320, 0.14, 'square', 0.1);
  }

  playExplosion() {
    this.playTone(140, 34, 0.38, 'sawtooth', 0.18);
  }

  playCountdown(go = false) {
    if (go) {
      this.playTone(784, 1046, 0.22, 'triangle', 0.14);
    } else {
      this.playTone(440, 440, 0.1, 'sine', 0.09);
    }
  }

  playVictory() {
    const notes = [523, 659, 784, 1046];
    notes.forEach((n, idx) => {
      setTimeout(() => this.playTone(n, n * 1.02, 0.2, 'triangle', 0.12), idx * 95);
    });
  }
}

export const soundFx = new SoundFxEngine();
