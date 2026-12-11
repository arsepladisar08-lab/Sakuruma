// Synthesized Web Audio sound effects for Snakes & Ladders (zero external assets)

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  freqStart: number,
  freqEnd: number,
  durationSec: number,
  type: OscillatorType,
  gainPeak: number,
  delaySec = 0
): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + durationSec);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  } catch {
    // Abaikan jika audio diblokir browser
  }
}

export function playDiceRattle(muted: boolean): void {
  if (muted) return;
  const clicks = [0, 0.07, 0.14, 0.22, 0.31];
  clicks.forEach((d, idx) => {
    playTone(320 + idx * 45, 190, 0.045, 'triangle', 0.08, d);
  });
}

export function playStepHop(stepIndex: number, muted: boolean): void {
  if (muted) return;
  // Warm ascending pentatonic woodblock hop
  const scale = [392, 440, 493.88, 587.33, 659.25, 783.99];
  const base = scale[stepIndex % scale.length];
  playTone(base, base * 1.18, 0.11, 'sine', 0.11, 0);
  playTone(base * 2, base * 2.1, 0.06, 'triangle', 0.04, 0.01);
}

export function playLadderFanfare(muted: boolean): void {
  if (muted) return;
  // Sparkling ascending harp arpeggio
  const notes = [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.51];
  notes.forEach((freq, idx) => {
    playTone(freq, freq * 1.02, 0.24, 'triangle', 0.11, idx * 0.075);
    playTone(freq * 1.5, freq * 1.5, 0.18, 'sine', 0.04, idx * 0.075 + 0.02);
  });
}

export function playSnakeSlide(muted: boolean): void {
  if (muted) return;
  // Dramatic descending cartoon slide + wobble
  playTone(720, 175, 0.62, 'sawtooth', 0.06, 0);
  playTone(540, 140, 0.65, 'triangle', 0.09, 0.05);
  playTone(190, 110, 0.18, 'sine', 0.1, 0.62);
}

export function playWinFanfare(muted: boolean): void {
  if (muted) return;
  const chord = [523.25, 659.25, 783.99, 1046.5];
  chord.forEach((f, idx) => {
    playTone(f, f, 0.45, 'triangle', 0.11, idx * 0.09);
  });
  playTone(1318.51, 1318.51, 0.6, 'sine', 0.1, 0.38);
}
