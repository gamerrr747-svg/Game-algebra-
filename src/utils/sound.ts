// Pure Web Audio API sound effects (works 100% offline with mute support)

class SoundController {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(freq: number, duration: number, type: OscillatorType = 'sine', delay = 0, gain = 0.08) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const vol = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    vol.gain.setValueAtTime(0.001, now);
    vol.gain.exponentialRampToValueAtTime(gain, now + 0.015);
    vol.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(vol);
    vol.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playCorrect() {
    this.playTone(523.25, 0.14, 'triangle', 0, 0.09); // C5
    this.playTone(659.25, 0.18, 'triangle', 0.09, 0.09); // E5
    this.playTone(783.99, 0.24, 'triangle', 0.18, 0.08); // G5
  }

  playIncorrect() {
    this.playTone(260, 0.16, 'sawtooth', 0, 0.05);
    this.playTone(220, 0.24, 'sawtooth', 0.12, 0.05);
  }

  playTick() {
    this.playTone(880, 0.05, 'sine', 0, 0.03);
  }

  playRoundStart() {
    this.playTone(440, 0.14, 'triangle', 0, 0.08);
    this.playTone(554.37, 0.14, 'triangle', 0.11, 0.08);
    this.playTone(659.25, 0.25, 'triangle', 0.22, 0.09);
  }

  playVictory() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.28, 'triangle', idx * 0.11, 0.1);
    });
  }
}

export const soundFX = new SoundController();
