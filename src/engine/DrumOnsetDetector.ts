import type { DrumLane } from '../music/playAlongModels';
import { computeRms, type DetectedNote } from './audioModels';

const LOW_CUTOFF_HZ = 150;
const HIGH_CUTOFF_HZ = 5000;
const MIN_LOW_ENERGY = 0.35;
const MIN_MID_ENERGY = 0.45;
const MIN_HIGH_ENERGY = 0.30;
const CRASH_ENERGY_THRESHOLD = 3.2;

function highestOneBit(value: number): number {
  let n = 1;
  while ((n << 1) <= value && (n << 1) > 0) n <<= 1;
  return n;
}

/**
 * Pure TypeScript radix-2 Cooley-Tukey FFT with Hann window.
 * Ported directly from DrumOnsetDetector.kt.
 */
export function magnitudeSpectrum(samples: Float32Array): Float32Array {
  const n = highestOneBit(samples.length);
  if (n < 16) return new Float32Array(0);

  const real = new Float64Array(n);
  const imag = new Float64Array(n);

  const denom = Math.max(1, n - 1);
  for (let i = 0; i < n; i++) {
    const w = 0.5 * (1.0 - Math.cos((2.0 * Math.PI * i) / denom));
    real[i] = samples[i] * w;
  }

  // Bit-reversal permutation
  let j = 0;
  for (let i = 1; i < n; i++) {
    let bit = n >> 1;
    while ((j & bit) !== 0) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
    if (i < j) {
      const tr = real[i];
      real[i] = real[j];
      real[j] = tr;
      const ti = imag[i];
      imag[i] = imag[j];
      imag[j] = ti;
    }
  }

  // Butterfly passes
  for (let len = 2; len <= n; len <<= 1) {
    const angle = (-2.0 * Math.PI) / len;
    const wLenR = Math.cos(angle);
    const wLenI = Math.sin(angle);
    const halfLen = len >> 1;
    for (let i = 0; i < n; i += len) {
      let wR = 1.0;
      let wI = 0.0;
      for (let k = 0; k < halfLen; k++) {
        const uR = real[i + k];
        const uI = imag[i + k];
        const vR = real[i + k + halfLen] * wR - imag[i + k + halfLen] * wI;
        const vI = real[i + k + halfLen] * wI + imag[i + k + halfLen] * wR;
        real[i + k] = uR + vR;
        imag[i + k] = uI + vI;
        real[i + k + halfLen] = uR - vR;
        imag[i + k + halfLen] = uI - vI;
        const nextWR = wR * wLenR - wI * wLenI;
        const nextWI = wR * wLenI + wI * wLenR;
        wR = nextWR;
        wI = nextWI;
      }
    }
  }

  const half = n >> 1;
  const magnitudes = new Float32Array(half);
  const norm = 2.0 / n;
  for (let i = 0; i < half; i++) {
    magnitudes[i] = Math.hypot(real[i], imag[i]) * norm;
  }
  return magnitudes;
}

/**
 * 3-band spectral percussion onset detector:
 * - Low (< 150 Hz) -> Kick (MIDI 36)
 * - Mid (150..5000 Hz) -> Snare (MIDI 38)
 * - High (> 5000 Hz) -> Hi-Hat (MIDI 42) or Crash (MIDI 49)
 */
export class DrumOnsetDetector {
  private sampleRate: number;
  private rmsNoiseFloor: number;
  private refractoryMs: number;
  private spikeRatio: number;

  private lowBaseline = 0;
  private midBaseline = 0;
  private highBaseline = 0;
  private lastLowHitMs = -1000;
  private lastMidHitMs = -1000;
  private lastHighHitMs = -1000;

  constructor(options?: {
    sampleRate?: number;
    rmsNoiseFloor?: number;
    refractoryMs?: number;
    spikeRatio?: number;
  }) {
    this.sampleRate = options?.sampleRate ?? 44100;
    this.rmsNoiseFloor = options?.rmsNoiseFloor ?? 0.02;
    this.refractoryMs = options?.refractoryMs ?? 65;
    this.spikeRatio = options?.spikeRatio ?? 2.2;
  }

  updateSampleRate(sampleRate: number): void {
    if (sampleRate > 8000) this.sampleRate = sampleRate;
  }

  updateNoiseFloor(rmsNoiseFloor: number): void {
    this.rmsNoiseFloor = Math.max(0.005, Math.min(0.12, rmsNoiseFloor));
  }

  processFrame(samples: Float32Array, timestampMs: number): DetectedNote | null {
    const rms = computeRms(samples);
    if (rms < this.rmsNoiseFloor) {
      this.lowBaseline *= 0.85;
      this.midBaseline *= 0.85;
      this.highBaseline *= 0.85;
      return null;
    }

    const spectrum = magnitudeSpectrum(samples);
    if (spectrum.length === 0) return null;

    const fftSize = spectrum.length * 2;
    const binHz = this.sampleRate / fftSize;

    let lowEnergy = 0;
    let midEnergy = 0;
    let highEnergy = 0;

    for (let i = 1; i < spectrum.length; i++) {
      const freq = i * binHz;
      const mag = spectrum[i];
      if (freq < LOW_CUTOFF_HZ) lowEnergy += mag;
      else if (freq <= HIGH_CUTOFF_HZ) midEnergy += mag;
      else highEnergy += mag;
    }

    const lowFlux = lowEnergy - this.lowBaseline * this.spikeRatio;
    const midFlux = midEnergy - this.midBaseline * this.spikeRatio;
    const highFlux = highEnergy - this.highBaseline * this.spikeRatio;

    this.lowBaseline = this.lowBaseline * 0.8 + lowEnergy * 0.2;
    this.midBaseline = this.midBaseline * 0.8 + midEnergy * 0.2;
    this.highBaseline = this.highBaseline * 0.8 + highEnergy * 0.2;

    const lowTriggered = lowFlux > MIN_LOW_ENERGY && timestampMs - this.lastLowHitMs >= this.refractoryMs;
    const midTriggered = midFlux > MIN_MID_ENERGY && timestampMs - this.lastMidHitMs >= this.refractoryMs;
    const highTriggered = highFlux > MIN_HIGH_ENERGY && timestampMs - this.lastHighHitMs >= this.refractoryMs;

    if (!lowTriggered && !midTriggered && !highTriggered) return null;

    const normLow = lowTriggered ? lowEnergy / MIN_LOW_ENERGY : 0;
    const normMid = midTriggered ? midEnergy / MIN_MID_ENERGY : 0;
    const normHigh = highTriggered ? highEnergy / MIN_HIGH_ENERGY : 0;

    let lane: DrumLane;
    let midi: number;
    let centerHz: number;
    let score: number;

    if (normLow >= normMid && normLow >= normHigh) {
      lane = 'KICK';
      midi = 36;
      centerHz = 80;
      score = normLow;
      this.lastLowHitMs = timestampMs;
    } else if (normMid >= normHigh) {
      lane = 'SNARE';
      midi = 38;
      centerHz = 280;
      score = normMid;
      this.lastMidHitMs = timestampMs;
    } else {
      const isCrash = highEnergy > CRASH_ENERGY_THRESHOLD;
      lane = isCrash ? 'CRASHES' : 'HI_HAT';
      midi = isCrash ? 49 : 42;
      centerHz = 7500;
      score = normHigh;
      this.lastHighHitMs = timestampMs;
    }

    const confidence = Math.max(0.55, Math.min(1.0, score / (score + 1.5)));
    return {
      midiNote: midi,
      frequency: centerHz,
      confidence,
      timestampMs,
      centsOffset: 0,
      source: 'MICROPHONE',
      drumLane: lane,
    };
  }

  reset(): void {
    this.lowBaseline = 0;
    this.midBaseline = 0;
    this.highBaseline = 0;
    this.lastLowHitMs = -1000;
    this.lastMidHitMs = -1000;
    this.lastHighHitMs = -1000;
  }
}
