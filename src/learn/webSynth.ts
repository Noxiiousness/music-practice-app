import { midiToFrequency } from '../engine/audioModels';

export type SymbolDemoKind =
  | 'P' | 'MP' | 'MF' | 'F' | 'FF'
  | 'CRESCENDO' | 'DECRESCENDO' | 'STACCATO' | 'LEGATO'
  | 'REPEAT' | 'DS_AL_CODA' | 'FERMATA';

export type LearnAudioDemo =
  | { type: 'PITCH'; midi: number }
  | { type: 'RHYTHM'; beats: number[]; isRest: boolean }
  | { type: 'SYMBOL'; demo: SymbolDemoKind }
  | { type: 'INTERVAL'; rootMidi: number; semitones: number }
  | { type: 'CHORD'; rootMidi: number; isMajor: boolean }
  | { type: 'MELODY'; midis: number[] };

let synthCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  try {
    if (!synthCtx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      synthCtx = new AudioCtx();
    }
    if (synthCtx.state === 'suspended') {
      void synthCtx.resume().catch(() => {});
    }
    return synthCtx;
  } catch {
    return null;
  }
}

function scheduleTone(ctx: AudioContext, startSec: number, durationSec: number, midi: number, volume: number): void {
  const osc = ctx.createOscillator();
  const overtone = ctx.createOscillator();
  const gain = ctx.createGain();
  const freq = midiToFrequency(midi);
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(freq, startSec);
  overtone.type = 'sine';
  overtone.frequency.setValueAtTime(freq * 2, startSec);

  const gOver = ctx.createGain();
  gOver.gain.setValueAtTime(0.22, startSec);

  gain.gain.setValueAtTime(0.0008, startSec);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.01, Math.min(0.45, volume)), startSec + 0.018);
  gain.gain.exponentialRampToValueAtTime(0.0008, startSec + Math.max(0.06, durationSec));

  osc.connect(gain);
  overtone.connect(gOver);
  gOver.connect(gain);
  gain.connect(ctx.destination);

  osc.start(startSec);
  overtone.start(startSec);
  osc.stop(startSec + durationSec + 0.03);
  overtone.stop(startSec + durationSec + 0.03);
}

export function playAudioDemo(demo: LearnAudioDemo): void {
  const ctx = getCtx();
  if (!ctx) return;
  const t0 = ctx.currentTime + 0.02;

  switch (demo.type) {
    case 'PITCH':
      scheduleTone(ctx, t0, 0.6, demo.midi, 0.34);
      break;
    case 'RHYTHM': {
      const beatSec = 0.56;
      if (demo.isRest) {
        const restBeats = demo.beats[0] ?? 1;
        scheduleTone(ctx, t0, 0.25, 67, 0.26);
        scheduleTone(ctx, t0 + (1 + restBeats) * beatSec, 0.35, 72, 0.3);
      } else {
        let cursor = 0;
        for (const d of demo.beats) {
          scheduleTone(ctx, t0 + cursor * beatSec, Math.max(0.08, d * beatSec * 0.9), 72, 0.3);
          cursor += d;
        }
      }
      break;
    }
    case 'SYMBOL': {
      const seq = (notes: Array<[number, number]>, dur: number, step: number) => {
        notes.forEach(([m, v], i) => scheduleTone(ctx, t0 + i * step, dur, m, v));
      };
      if (demo.demo === 'P') seq([[64, 0.08], [67, 0.08], [72, 0.09]], 0.32, 0.35);
      else if (demo.demo === 'MP') seq([[64, 0.14], [67, 0.14], [72, 0.16]], 0.32, 0.35);
      else if (demo.demo === 'MF') seq([[64, 0.24], [67, 0.24], [72, 0.26]], 0.32, 0.35);
      else if (demo.demo === 'F') seq([[64, 0.34], [67, 0.34], [72, 0.36]], 0.32, 0.35);
      else if (demo.demo === 'FF') seq([[64, 0.44], [67, 0.44], [72, 0.45]], 0.32, 0.35);
      else if (demo.demo === 'CRESCENDO') seq([[60, 0.07], [64, 0.16], [67, 0.28], [72, 0.42]], 0.28, 0.3);
      else if (demo.demo === 'DECRESCENDO') seq([[72, 0.42], [67, 0.28], [64, 0.16], [60, 0.07]], 0.28, 0.3);
      else if (demo.demo === 'STACCATO') seq([[60, 0.3], [64, 0.3], [67, 0.3], [72, 0.3]], 0.08, 0.28);
      else if (demo.demo === 'LEGATO') seq([[60, 0.26], [64, 0.26], [67, 0.26], [72, 0.26]], 0.44, 0.3);
      else if (demo.demo === 'REPEAT') seq([[60, 0.26], [64, 0.26], [67, 0.26], [60, 0.26], [64, 0.26], [67, 0.26]], 0.22, 0.26);
      else if (demo.demo === 'DS_AL_CODA') seq([[60, 0.26], [64, 0.26], [67, 0.24], [65, 0.24], [60, 0.28], [64, 0.28], [72, 0.36]], 0.22, 0.25);
      else if (demo.demo === 'FERMATA') {
        scheduleTone(ctx, t0, 0.26, 60, 0.28);
        scheduleTone(ctx, t0 + 0.3, 0.26, 64, 0.28);
        scheduleTone(ctx, t0 + 0.6, 1.25, 67, 0.34);
      }
      break;
    }
    case 'INTERVAL':
      scheduleTone(ctx, t0, 0.42, demo.rootMidi, 0.3);
      scheduleTone(ctx, t0 + 0.44, 0.44, demo.rootMidi + demo.semitones, 0.3);
      scheduleTone(ctx, t0 + 0.96, 0.62, demo.rootMidi, 0.22);
      scheduleTone(ctx, t0 + 0.96, 0.62, demo.rootMidi + demo.semitones, 0.22);
      break;
    case 'CHORD': {
      const third = demo.rootMidi + (demo.isMajor ? 4 : 3);
      const fifth = demo.rootMidi + 7;
      scheduleTone(ctx, t0, 0.38, demo.rootMidi, 0.25);
      scheduleTone(ctx, t0 + 0.2, 0.38, third, 0.25);
      scheduleTone(ctx, t0 + 0.4, 0.38, fifth, 0.25);
      scheduleTone(ctx, t0 + 0.86, 0.72, demo.rootMidi, 0.19);
      scheduleTone(ctx, t0 + 0.86, 0.72, third, 0.19);
      scheduleTone(ctx, t0 + 0.86, 0.72, fifth, 0.19);
      break;
    }
    case 'MELODY':
      demo.midis.forEach((m, i) => scheduleTone(ctx, t0 + i * 0.36, 0.32, m, 0.3));
      break;
  }
}

/**
 * Continuous sustaining pitch drone (root + gentle fifth + soft octave)
 * using Web Audio oscillators with smooth gain ramps.
 */
export class WebRootDrone {
  private ctx: AudioContext | null = null;
  private oscs: OscillatorNode[] = [];
  private masterGain: GainNode | null = null;
  private running = false;

  start(rootMidi: number = 48, volume: number = 0.22): void {
    this.stop();
    const ctx = getCtx();
    if (!ctx) return;
    this.ctx = ctx;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.02, Math.min(0.4, volume)), ctx.currentTime + 0.25);
    gain.connect(ctx.destination);
    this.masterGain = gain;

    const partials: Array<{ offset: number; amp: number; type: OscillatorType }> = [
      { offset: 0, amp: 0.55, type: 'sine' },
      { offset: 7, amp: 0.24, type: 'triangle' },
      { offset: 12, amp: 0.14, type: 'sine' },
    ];

    this.oscs = partials.map((p) => {
      const osc = ctx.createOscillator();
      const og = ctx.createGain();
      osc.type = p.type;
      osc.frequency.setValueAtTime(midiToFrequency(rootMidi + p.offset), ctx.currentTime);
      og.gain.setValueAtTime(p.amp, ctx.currentTime);
      osc.connect(og);
      og.connect(gain);
      osc.start();
      return osc;
    });
    this.running = true;
  }

  setRootMidi(rootMidi: number): void {
    if (!this.running || !this.ctx || this.oscs.length < 3) return;
    const now = this.ctx.currentTime;
    this.oscs[0].frequency.setTargetAtTime(midiToFrequency(rootMidi), now, 0.04);
    this.oscs[1].frequency.setTargetAtTime(midiToFrequency(rootMidi + 7), now, 0.04);
    this.oscs[2].frequency.setTargetAtTime(midiToFrequency(rootMidi + 12), now, 0.04);
  }

  stop(): void {
    if (!this.running && this.oscs.length === 0) return;
    this.running = false;
    const ctx = this.ctx;
    const oldOscs = this.oscs;
    const oldGain = this.masterGain;
    this.oscs = [];
    this.masterGain = null;
    if (ctx && oldGain) {
      const now = ctx.currentTime;
      oldGain.gain.cancelScheduledValues(now);
      oldGain.gain.setTargetAtTime(0.0001, now, 0.04);
      window.setTimeout(() => {
        for (const o of oldOscs) {
          try {
            o.stop();
            o.disconnect();
          } catch {
            // Already stopped
          }
        }
        oldGain.disconnect();
      }, 150);
    }
  }
}
