// Pure & browser helpers untuk perekaman suara Sakuruma (Tahap 4B):
// MediaRecorder (webm/opus -> mp4 -> ogg), ~32 kbps, batas 45 detik,
// kalibrasi noise floor 400 ms dengan batas atas, dan auto-stop hening ~2 detik.

export const VOICE_AUDIO_BITS_PER_SECOND = 32_000;
export const VOICE_MAX_DURATION_MS = 45_000;
export const VOICE_NOISE_CALIBRATION_MS = 400;
export const VOICE_NOISE_FLOOR_MAX = 0.08;
export const VOICE_SILENCE_STOP_MS = 2_000;

export const PREFERRED_AUDIO_MIME_TYPES: readonly string[] = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4;codecs=mp4a.40.2',
  'audio/mp4',
  'audio/ogg;codecs=opus',
  'audio/ogg',
];

/**
 * Memilih MIME rekaman terbaik sesuai urutan prioritas:
 * webm/opus -> mp4 -> ogg.
 */
export function pickSupportedAudioMimeType(
  isTypeSupported?: (mime: string) => boolean
): string {
  const checker =
    isTypeSupported ||
    (typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function'
      ? (m: string) => MediaRecorder.isTypeSupported(m)
      : null);

  if (!checker) return 'audio/webm;codecs=opus';

  for (const candidate of PREFERRED_AUDIO_MIME_TYPES) {
    try {
      if (checker(candidate)) return candidate;
    } catch {
      // Lanjut kandidat berikutnya
    }
  }
  return '';
}

export interface NoiseSilenceState {
  startedAt: number;
  calibrating: boolean;
  noiseFloor: number;
  speechThreshold: number;
  hasHeardSpeech: boolean;
  lastSpeechAt: number | null;
  calibrationSamples: number[];
}

export interface NoiseSilenceStepResult {
  calibrating: boolean;
  isSpeaking: boolean;
  shouldAutoStop: boolean;
  reason: 'none' | 'silence' | 'max_duration';
  noiseFloor: number;
  speechThreshold: number;
}

/**
 * State machine pure untuk kalibrasi noise 400 ms (dengan batas atas noiseFloor)
 * dan deteksi hening ~2 detik pasca-bicara serta batas maksimal 45 detik.
 */
export function createNoiseSilenceTracker(startedAt: number) {
  const state: NoiseSilenceState = {
    startedAt,
    calibrating: true,
    noiseFloor: 0.015,
    speechThreshold: 0.04,
    hasHeardSpeech: false,
    lastSpeechAt: null,
    calibrationSamples: [],
  };

  return {
    getState: () => ({ ...state }),
    step(rms: number, nowMs: number): NoiseSilenceStepResult {
      const elapsed = Math.max(0, nowMs - state.startedAt);
      const clampedRms = Number.isFinite(rms) ? Math.max(0, Math.min(1, rms)) : 0;

      if (elapsed >= VOICE_MAX_DURATION_MS) {
        return {
          calibrating: false,
          isSpeaking: false,
          shouldAutoStop: true,
          reason: 'max_duration',
          noiseFloor: state.noiseFloor,
          speechThreshold: state.speechThreshold,
        };
      }

      if (state.calibrating) {
        state.calibrationSamples.push(clampedRms);
        // Jika pengguna langsung bicara keras saat kalibrasi, tetap tandai pernah mendengar suara
        if (clampedRms > VOICE_NOISE_FLOOR_MAX) {
          state.hasHeardSpeech = true;
          state.lastSpeechAt = nowMs;
        }
        if (elapsed >= VOICE_NOISE_CALIBRATION_MS) {
          state.calibrating = false;
          // Ambil persentil bawah/median agar ucapan mendadak tidak mendongkrak noiseFloor,
          // lalu kunci dengan batas atas VOICE_NOISE_FLOOR_MAX
          const sorted = [...state.calibrationSamples].sort((a, b) => a - b);
          const p35Index = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.35));
          const rawFloor = sorted.length > 0 ? sorted[p35Index] : 0.015;
          state.noiseFloor = Math.min(VOICE_NOISE_FLOOR_MAX, Math.max(0.008, rawFloor));
          state.speechThreshold = Math.max(0.028, state.noiseFloor * 1.9 + 0.016);
        }
        return {
          calibrating: state.calibrating,
          isSpeaking: clampedRms > VOICE_NOISE_FLOOR_MAX,
          shouldAutoStop: false,
          reason: 'none',
          noiseFloor: state.noiseFloor,
          speechThreshold: state.speechThreshold,
        };
      }

      const isSpeaking = clampedRms >= state.speechThreshold;
      if (isSpeaking) {
        state.hasHeardSpeech = true;
        state.lastSpeechAt = nowMs;
      }

      const silentElapsed =
        state.hasHeardSpeech && state.lastSpeechAt !== null ? nowMs - state.lastSpeechAt : 0;

      if (state.hasHeardSpeech && silentElapsed >= VOICE_SILENCE_STOP_MS) {
        return {
          calibrating: false,
          isSpeaking: false,
          shouldAutoStop: true,
          reason: 'silence',
          noiseFloor: state.noiseFloor,
          speechThreshold: state.speechThreshold,
        };
      }

      return {
        calibrating: false,
        isSpeaking,
        shouldAutoStop: false,
        reason: 'none',
        noiseFloor: state.noiseFloor,
        speechThreshold: state.speechThreshold,
      };
    },
  };
}

export function computeRmsFromTimeDomain(samples: Uint8Array): number {
  if (!samples.length) return 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const centered = (samples[i] - 128) / 128;
    sumSq += centered * centered;
  }
  return Math.sqrt(sumSq / samples.length);
}

export function buildWaveformBars(samples: Uint8Array, barCount = 16): number[] {
  if (!samples.length || barCount <= 0) return Array.from({ length: Math.max(1, barCount) }, () => 0.12);
  const step = Math.max(1, Math.floor(samples.length / barCount));
  const bars: number[] = [];
  for (let i = 0; i < barCount; i += 1) {
    let peak = 0;
    const start = i * step;
    const end = Math.min(samples.length, start + step);
    for (let j = start; j < end; j += 1) {
      const mag = Math.abs((samples[j] - 128) / 128);
      if (mag > peak) peak = mag;
    }
    bars.push(Math.max(0.12, Math.min(1, peak * 2.4)));
  }
  return bars;
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = res.indexOf(',');
      resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res);
    };
    reader.onerror = () => reject(new Error('Gagal membaca data rekaman audio.'));
    reader.readAsDataURL(blob);
  });
}
