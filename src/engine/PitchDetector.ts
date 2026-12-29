import {
  computeRms,
  frequencyToMidiAndCents,
  type DetectedNote,
} from './audioModels';

export interface PitchResult {
  frequencyHz: number;
  confidence: number;
}

/**
 * Pure TypeScript YIN pitch detector with parabolic lag interpolation.
 * Ported directly from PitchDetector.kt.
 */
export function detectPitch(
  samples: Float32Array,
  sampleRate: number = 44100,
  minFreqHz: number = 38.0,
  maxFreqHz: number = 2100.0,
  yinThreshold: number = 0.15
): PitchResult | null {
  const halfSize = Math.floor(samples.length / 2);
  if (halfSize < 64) return null;

  const minLag = Math.max(2, Math.floor(sampleRate / maxFreqHz));
  const maxLag = Math.min(halfSize - 2, Math.floor(sampleRate / minFreqHz));
  if (minLag >= maxLag) return null;

  // Step 1: Squared difference function d(tau)
  const diff = new Float64Array(maxLag + 2);
  for (let tau = 1; tau <= maxLag + 1; tau++) {
    let sum = 0;
    for (let i = 0; i < halfSize; i++) {
      const delta = samples[i] - samples[i + tau];
      sum += delta * delta;
    }
    diff[tau] = sum;
  }

  // Step 2: Cumulative mean normalized difference function (CMND)
  const cmnd = new Float64Array(maxLag + 2);
  cmnd[0] = 1.0;
  let runningSum = 0;
  for (let tau = 1; tau <= maxLag + 1; tau++) {
    runningSum += diff[tau];
    cmnd[tau] = runningSum > 1e-12 ? (diff[tau] * tau) / runningSum : 1.0;
  }

  // Step 3: Absolute threshold — pick first local minimum below yinThreshold
  let tauEstimate = -1;
  for (let tau = minLag; tau <= maxLag; tau++) {
    if (cmnd[tau] < yinThreshold) {
      let bestTau = tau;
      while (bestTau + 1 <= maxLag && cmnd[bestTau + 1] < cmnd[bestTau]) {
        bestTau++;
      }
      tauEstimate = bestTau;
      break;
    }
  }

  // Fallback to global minimum if reasonably periodic
  if (tauEstimate === -1) {
    let minVal = Infinity;
    let minIdx = -1;
    for (let tau = minLag; tau <= maxLag; tau++) {
      if (cmnd[tau] < minVal) {
        minVal = cmnd[tau];
        minIdx = tau;
      }
    }
    if (minIdx === -1 || minVal >= 0.25) return null;
    tauEstimate = minIdx;
  }

  // Step 4: Parabolic interpolation around tauEstimate
  const x0 = tauEstimate > 1 ? cmnd[tauEstimate - 1] : cmnd[tauEstimate];
  const x1 = cmnd[tauEstimate];
  const x2 = tauEstimate + 1 <= maxLag + 1 ? cmnd[tauEstimate + 1] : cmnd[tauEstimate];
  const denom = 2.0 * (2.0 * x1 - x2 - x0);
  const betterTau = Math.abs(denom) > 1e-12 ? tauEstimate + (x2 - x0) / denom : tauEstimate;

  if (betterTau <= 0) return null;
  const frequencyHz = sampleRate / betterTau;
  if (frequencyHz < minFreqHz || frequencyHz > maxFreqHz) return null;

  const confidence = Math.max(0, Math.min(1, 1.0 - cmnd[tauEstimate]));
  return { frequencyHz, confidence };
}

/**
 * Stateful pitch-frame gate enforcing:
 * - RMS noise-floor rejection
 * - 18 ms pick-attack transient ignore window
 */
export class PitchFrameGate {
  private sampleRate: number;
  private rmsNoiseFloor: number;
  private pickAttackIgnoreMs: number;
  private onsetBoostRatio: number;
  private minConfidence: number;
  private referenceA4Hz: number;

  private previousRms = 0;
  private ignoreUntilMs = 0;
  private wasBelowFloor = true;

  constructor(options?: {
    sampleRate?: number;
    rmsNoiseFloor?: number;
    pickAttackIgnoreMs?: number;
    onsetBoostRatio?: number;
    minConfidence?: number;
    referenceA4Hz?: number;
  }) {
    this.sampleRate = options?.sampleRate ?? 44100;
    this.rmsNoiseFloor = options?.rmsNoiseFloor ?? 0.015;
    this.pickAttackIgnoreMs = options?.pickAttackIgnoreMs ?? 18;
    this.onsetBoostRatio = options?.onsetBoostRatio ?? 2.4;
    this.minConfidence = options?.minConfidence ?? 0.78;
    this.referenceA4Hz = options?.referenceA4Hz ?? 440;
  }

  updateSampleRate(sampleRate: number): void {
    if (sampleRate > 8000) this.sampleRate = sampleRate;
  }

  updateReferenceA4(referenceHz: number): void {
    if (referenceHz >= 400 && referenceHz <= 480) {
      this.referenceA4Hz = referenceHz;
    }
  }

  updateSettings(rmsNoiseFloor: number, pickAttackIgnoreMs: number): void {
    this.rmsNoiseFloor = Math.max(0.003, Math.min(0.1, rmsNoiseFloor));
    this.pickAttackIgnoreMs = Math.max(0, Math.min(40, pickAttackIgnoreMs));
  }

  processFrame(samples: Float32Array, timestampMs: number): DetectedNote | null {
    const rms = computeRms(samples);

    if (rms < this.rmsNoiseFloor) {
      this.previousRms = rms;
      this.wasBelowFloor = true;
      return null;
    }

    const isSharpAttack =
      this.wasBelowFloor || (this.previousRms > 0 && rms > this.previousRms * this.onsetBoostRatio);
    this.previousRms = rms;
    this.wasBelowFloor = false;

    if (isSharpAttack) {
      this.ignoreUntilMs = timestampMs + this.pickAttackIgnoreMs;
      return null;
    }

    if (timestampMs < this.ignoreUntilMs) {
      return null;
    }

    const pitch = detectPitch(samples, this.sampleRate);
    if (!pitch || pitch.confidence < this.minConfidence) return null;

    const { midi, cents } = frequencyToMidiAndCents(pitch.frequencyHz, this.referenceA4Hz);
    return {
      midiNote: midi,
      frequency: pitch.frequencyHz,
      confidence: pitch.confidence,
      timestampMs,
      centsOffset: cents,
      source: 'MICROPHONE',
    };
  }

  reset(): void {
    this.previousRms = 0;
    this.ignoreUntilMs = 0;
    this.wasBelowFloor = true;
  }
}
