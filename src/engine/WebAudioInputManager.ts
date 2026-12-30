import { computeRms, type AudioDetectionMode, type DetectedNote } from './audioModels';
import { DrumOnsetDetector } from './DrumOnsetDetector';
import { PitchFrameGate } from './PitchDetector';

const MAX_PITCH_WINDOW_SIZE = 4096;
const BASS_HOP_SAMPLES = 512;
const DRUM_WINDOW_SIZE = 1024;

const WORKLET_PROCESSOR_SOURCE = `
class RawPcmCaptureProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const input = inputs[0];
    if (input && input[0] && input[0].length > 0) {
      this.port.postMessage(input[0].slice(0));
    }
    return true;
  }
}
registerProcessor('raw-pcm-capture', RawPcmCaptureProcessor);
`;

export interface WebAudioInputCallbacks {
  onDetectedNote: (note: DetectedNote) => void;
  onRmsLevel: (rms: number) => void;
  onAudioSuspendedChange: (suspended: boolean) => void;
  onError?: (message: string) => void;
}

/**
 * Web Audio microphone capture engine using raw instrument constraints
 * (echoCancellation: false, noiseSuppression: false, autoGainControl: false),
 * AudioWorklet PCM streaming (with AnalyserNode fallback), and iPad Safari unlock support.
 */
export class WebAudioInputManager {
  private audioCtx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private analyserNode: AnalyserNode | null = null;
  private workletBlobUrl: string | null = null;
  private fallbackRafId = 0;

  private pitchGate = new PitchFrameGate();
  private drumDetector = new DrumOnsetDetector();
  private pitchWindow = new Float32Array(MAX_PITCH_WINDOW_SIZE);
  private activePitchWindowSize: 2048 | 4096 = 2048;
  private pitchHopAccum = 0;
  private drumFrame = new Float32Array(DRUM_WINDOW_SIZE);
  private drumFill = 0;

  private mode: AudioDetectionMode = 'PITCH';
  private callbacks: WebAudioInputCallbacks;
  private active = false;

  constructor(callbacks: WebAudioInputCallbacks) {
    this.callbacks = callbacks;
  }

  setMode(mode: AudioDetectionMode): void {
    this.mode = mode;
    this.pitchGate.reset();
    this.drumDetector.reset();
  }

  setMicGateSettings(rmsNoiseFloor: number, pickAttackDelayMs: number): void {
    this.pitchGate.updateSettings(rmsNoiseFloor, pickAttackDelayMs);
    this.drumDetector.updateNoiseFloor(rmsNoiseFloor);
  }

  setPitchRange(minFreqHz: number, maxFreqHz: number, windowSize: 2048 | 4096 = 2048): void {
    this.pitchGate.updatePitchRange(minFreqHz, maxFreqHz);
    if (this.activePitchWindowSize !== windowSize) {
      this.activePitchWindowSize = windowSize;
      this.pitchHopAccum = 0;
      this.pitchGate.reset();
    }
  }

  isRunning(): boolean {
    return this.active;
  }

  async unlockAudio(): Promise<boolean> {
    if (!this.audioCtx) return false;
    if (this.audioCtx.state === 'suspended') {
      try {
        await this.audioCtx.resume();
      } catch {
        // User gesture may still be required
      }
    }
    const stillSuspended = this.audioCtx.state === 'suspended';
    this.callbacks.onAudioSuspendedChange(stillSuspended);
    return !stillSuspended;
  }

  async start(mode: AudioDetectionMode = this.mode): Promise<boolean> {
    this.mode = mode;
    if (this.active) return true;

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.callbacks.onError?.('Microphone capture is not supported in this browser.');
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      this.stream = stream;

      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      this.audioCtx = ctx;

      this.pitchGate.updateSampleRate(ctx.sampleRate);
      this.drumDetector.updateSampleRate(ctx.sampleRate);
      this.pitchGate.reset();
      this.drumDetector.reset();
      this.pitchWindow.fill(0);
      this.pitchHopAccum = 0;
      this.drumFrame.fill(0);
      this.drumFill = 0;

      ctx.onstatechange = () => {
        this.callbacks.onAudioSuspendedChange(ctx.state === 'suspended');
      };

      if (ctx.state === 'suspended') {
        this.callbacks.onAudioSuspendedChange(true);
        await ctx.resume().catch(() => {});
        this.callbacks.onAudioSuspendedChange(ctx.state === 'suspended');
      }

      const source = ctx.createMediaStreamSource(stream);
      this.sourceNode = source;

      if (ctx.audioWorklet && typeof Blob !== 'undefined') {
        try {
          const blob = new Blob([WORKLET_PROCESSOR_SOURCE], { type: 'application/javascript' });
          this.workletBlobUrl = URL.createObjectURL(blob);
          await ctx.audioWorklet.addModule(this.workletBlobUrl);
          const worklet = new AudioWorkletNode(ctx, 'raw-pcm-capture');
          worklet.port.onmessage = (event: MessageEvent<Float32Array>) => {
            if (!this.active) return;
            this.handlePcmChunk(event.data);
          };
          source.connect(worklet);
          this.workletNode = worklet;
        } catch {
          this.setupAnalyserFallback(ctx, source);
        }
      } else {
        this.setupAnalyserFallback(ctx, source);
      }

      this.active = true;
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Microphone permission denied.';
      this.callbacks.onError?.(msg);
      this.stop();
      return false;
    }
  }

  private setupAnalyserFallback(ctx: AudioContext, source: MediaStreamAudioSourceNode): void {
    const analyser = ctx.createAnalyser();
    analyser.fftSize = MAX_PITCH_WINDOW_SIZE;
    source.connect(analyser);
    this.analyserNode = analyser;
    const buf = new Float32Array(MAX_PITCH_WINDOW_SIZE);

    const poll = () => {
      if (!this.active || !this.analyserNode) return;
      this.analyserNode.getFloatTimeDomainData(buf);
      this.handlePcmChunk(buf);
      this.fallbackRafId = requestAnimationFrame(poll);
    };
    this.fallbackRafId = requestAnimationFrame(poll);
  }

  private handlePcmChunk(chunk: Float32Array): void {
    const nowMs = Date.now();
    const len = chunk.length;
    if (len >= MAX_PITCH_WINDOW_SIZE) {
      this.pitchWindow.set(chunk.subarray(len - MAX_PITCH_WINDOW_SIZE));
    } else {
      this.pitchWindow.copyWithin(0, len);
      this.pitchWindow.set(chunk, MAX_PITCH_WINDOW_SIZE - len);
    }

    const activeSlice = this.activePitchWindowSize === 4096
      ? this.pitchWindow
      : this.pitchWindow.subarray(MAX_PITCH_WINDOW_SIZE - 2048);

    const rms = computeRms(activeSlice);
    this.callbacks.onRmsLevel(rms);

    if (this.mode === 'DRUMS') {
      for (let i = 0; i < len; i++) {
        this.drumFrame[this.drumFill++] = chunk[i];
        if (this.drumFill >= DRUM_WINDOW_SIZE) {
          this.drumFill = 0;
          const hit = this.drumDetector.processFrame(this.drumFrame, nowMs);
          if (hit) this.callbacks.onDetectedNote(hit);
        }
      }
    } else {
      if (this.activePitchWindowSize === 4096) {
        this.pitchHopAccum += len;
        if (this.pitchHopAccum < BASS_HOP_SAMPLES) return;
        this.pitchHopAccum = 0;
      }
      const detected = this.pitchGate.processFrame(activeSlice, nowMs);
      if (detected) this.callbacks.onDetectedNote(detected);
    }
  }

  stop(): void {
    this.active = false;
    if (this.fallbackRafId) {
      cancelAnimationFrame(this.fallbackRafId);
      this.fallbackRafId = 0;
    }
    this.workletNode?.disconnect();
    this.workletNode = null;
    this.analyserNode?.disconnect();
    this.analyserNode = null;
    this.sourceNode?.disconnect();
    this.sourceNode = null;
    if (this.workletBlobUrl) {
      URL.revokeObjectURL(this.workletBlobUrl);
      this.workletBlobUrl = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    this.callbacks.onRmsLevel(0);
    this.callbacks.onAudioSuspendedChange(false);
  }
}

let sharedClickCtx: AudioContext | null = null;

export function playMetronomeClick(accent: boolean, volume: number = 0.8): void {
  const clamped = Math.max(0, Math.min(1, volume));
  if (clamped <= 0.01) return;
  try {
    if (!sharedClickCtx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      sharedClickCtx = new AudioCtx();
    }
    if (sharedClickCtx.state === 'suspended') {
      void sharedClickCtx.resume().catch(() => {});
    }
    const osc = sharedClickCtx.createOscillator();
    const gain = sharedClickCtx.createGain();
    osc.type = 'sine';
    osc.frequency.value = accent ? 1200 : 880;
    const now = sharedClickCtx.currentTime;
    gain.gain.setValueAtTime(clamped * (accent ? 0.55 : 0.35), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    osc.connect(gain);
    gain.connect(sharedClickCtx.destination);
    osc.start(now);
    osc.stop(now + 0.04);
  } catch {
    // Gracefully skip if audio unavailable
  }
}
