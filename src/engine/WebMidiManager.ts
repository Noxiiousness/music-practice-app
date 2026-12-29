import { midiToFrequency, type DetectedNote } from './audioModels';

interface MidiInputLike {
  name?: string;
  onmidimessage: ((event: { data: Uint8Array | null }) => void) | null;
}

interface MidiAccessLike {
  inputs: {
    values(): IterableIterator<MidiInputLike>;
  };
  onstatechange: (() => void) | null;
}

interface NavigatorWithMidi {
  requestMIDIAccess?: () => Promise<MidiAccessLike>;
}

/**
 * Safely checks whether the current browser exposes Web MIDI API.
 * Returns false on iPadOS/iOS Safari without throwing or crashing.
 */
export function isWebMidiSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof (navigator as NavigatorWithMidi).requestMIDIAccess === 'function'
  );
}

export interface WebMidiCallbacks {
  onConnectionChange: (connected: boolean, deviceName: string | null) => void;
  onDetectedNote: (note: DetectedNote) => void;
  onActiveNotesChange: (activeMidis: Set<number>) => void;
}

/**
 * Safe Web MIDI manager providing zero-latency polyphonic keyboard input on
 * Chrome/Android/Desktop while remaining a graceful no-op on iPadOS Safari.
 */
export class WebMidiManager {
  private access: MidiAccessLike | null = null;
  private activeNotes = new Set<number>();
  private callbacks: WebMidiCallbacks;

  constructor(callbacks: WebMidiCallbacks) {
    this.callbacks = callbacks;
  }

  async start(): Promise<boolean> {
    if (!isWebMidiSupported()) {
      this.callbacks.onConnectionChange(false, null);
      return false;
    }
    try {
      const request = (navigator as NavigatorWithMidi).requestMIDIAccess!;
      const access = await request.call(navigator);
      this.access = access;
      access.onstatechange = () => this.bindInputs();
      this.bindInputs();
      return true;
    } catch {
      this.callbacks.onConnectionChange(false, null);
      return false;
    }
  }

  private bindInputs(): void {
    if (!this.access) return;
    const inputs = Array.from(this.access.inputs.values());
    if (inputs.length === 0) {
      this.activeNotes.clear();
      this.callbacks.onActiveNotesChange(new Set());
      this.callbacks.onConnectionChange(false, null);
      return;
    }

    for (const input of inputs) {
      input.onmidimessage = (event) => this.handleMessage(event.data);
    }
    this.callbacks.onConnectionChange(true, inputs[0]?.name ?? 'USB-MIDI Device');
  }

  private handleMessage(data: Uint8Array | null): void {
    if (!data || data.length < 3) return;
    const status = data[0] & 0xf0;
    const midiNote = data[1];
    const velocity = data[2];

    if (status === 0x90 && velocity > 0) {
      this.activeNotes.add(midiNote);
      this.callbacks.onActiveNotesChange(new Set(this.activeNotes));
      this.callbacks.onDetectedNote({
        midiNote,
        frequency: midiToFrequency(midiNote),
        confidence: Math.max(0.5, Math.min(1, velocity / 127)),
        timestampMs: Date.now(),
        centsOffset: 0,
        source: 'USB_MIDI',
      });
    } else if (status === 0x80 || (status === 0x90 && velocity === 0)) {
      this.activeNotes.delete(midiNote);
      this.callbacks.onActiveNotesChange(new Set(this.activeNotes));
    }
  }

  stop(): void {
    if (this.access) {
      for (const input of this.access.inputs.values()) {
        input.onmidimessage = null;
      }
      this.access.onstatechange = null;
      this.access = null;
    }
    this.activeNotes.clear();
    this.callbacks.onActiveNotesChange(new Set());
    this.callbacks.onConnectionChange(false, null);
  }
}
