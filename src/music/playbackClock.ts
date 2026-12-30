export const DEFAULT_TICKS_PER_BEAT = 960;

export interface PlaybackClockSnapshot {
  timeMs: number;
  tick: number;
}

/**
 * High-precision playback clock that decouples 60/120fps visualizers from
 * coarse audio/alphaTab `playerPositionChanged` callbacks.
 *
 * - Interpolates smooth sub-frame time using `performance.now()` and `playbackSpeed`.
 * - Gently lerps out medium drift (~45–250ms) so the tab strip stays dead-locked
 *   to audio without jumping visibly.
 * - Hard-snaps on explicit seeks, stops, score loads, or large jumps (> 250ms).
 */
export class PlaybackClock {
  private lastSongTimeMs = 0;
  private lastSongTick = 0;
  private lastPerfNowMs = 0;
  private smoothTimeMs = 0;
  private smoothTick = 0;
  private prevSamplePerfMs = 0;
  private hasPrevSample = false;
  private playbackSpeed = 1.0;
  private baseBpm = 100;
  private isPlaying = false;

  setPlaying(playing: boolean, perfNowMs: number): void {
    if (this.isPlaying === playing) return;
    if (!playing) {
      // Freeze cleanly at the interpolated position when pausing
      const current = this.sample(perfNowMs);
      this.lastSongTimeMs = current.timeMs;
      this.lastSongTick = current.tick;
      this.smoothTimeMs = current.timeMs;
      this.smoothTick = current.tick;
      this.isPlaying = false;
      this.lastPerfNowMs = perfNowMs;
      this.prevSamplePerfMs = perfNowMs;
      this.hasPrevSample = true;
    } else {
      this.isPlaying = true;
      this.lastPerfNowMs = perfNowMs;
      this.prevSamplePerfMs = perfNowMs;
      this.hasPrevSample = true;
    }
  }

  setTempo(playbackSpeed: number, baseBpm: number, perfNowMs: number): void {
    if (this.isPlaying) {
      const current = this.sample(perfNowMs);
      this.lastSongTimeMs = current.timeMs;
      this.lastSongTick = current.tick;
      this.lastPerfNowMs = perfNowMs;
      this.prevSamplePerfMs = perfNowMs;
      this.hasPrevSample = true;
    }
    this.playbackSpeed = Math.max(0.1, Math.min(2.0, playbackSpeed || 1.0));
    this.baseBpm = Math.max(20, baseBpm || 100);
  }

  snapTo(songTimeMs: number, songTick: number, perfNowMs: number): void {
    const safeMs = Math.max(0, songTimeMs);
    const safeTick = Math.max(0, songTick);
    this.lastSongTimeMs = safeMs;
    this.lastSongTick = safeTick;
    this.smoothTimeMs = safeMs;
    this.smoothTick = safeTick;
    this.lastPerfNowMs = perfNowMs;
    this.prevSamplePerfMs = perfNowMs;
    this.hasPrevSample = true;
  }

  syncAuthoritative(params: {
    songTimeMs: number;
    songTick: number;
    perfNowMs: number;
    playbackSpeed: number;
    baseBpm: number;
    isSeek?: boolean;
  }): void {
    const safeMs = Math.max(0, params.songTimeMs);
    const safeTick = Math.max(0, params.songTick);
    this.playbackSpeed = Math.max(0.1, Math.min(2.0, params.playbackSpeed || 1.0));
    this.baseBpm = Math.max(20, params.baseBpm || 100);

    const driftMs = Math.abs(safeMs - this.smoothTimeMs);
    const shouldHardSnap = !this.isPlaying || Boolean(params.isSeek) || driftMs > 250;

    this.lastSongTimeMs = safeMs;
    this.lastSongTick = safeTick;
    this.lastPerfNowMs = params.perfNowMs;

    if (shouldHardSnap) {
      this.smoothTimeMs = safeMs;
      this.smoothTick = safeTick;
      this.prevSamplePerfMs = params.perfNowMs;
      this.hasPrevSample = true;
    }
  }

  sample(perfNowMs: number): PlaybackClockSnapshot {
    if (!this.isPlaying) {
      return {
        timeMs: this.lastSongTimeMs,
        tick: this.lastSongTick,
      };
    }

    const dtMs = this.hasPrevSample
      ? Math.max(0, Math.min(250, perfNowMs - this.prevSamplePerfMs))
      : 0;
    this.prevSamplePerfMs = perfNowMs;
    this.hasPrevSample = true;

    const elapsedSinceAuthMs = Math.max(0, perfNowMs - this.lastPerfNowMs);
    const expectedSongTimeMs = this.lastSongTimeMs + elapsedSinceAuthMs * this.playbackSpeed;

    // Advance smoothly at frame rate
    this.smoothTimeMs += dtMs * this.playbackSpeed;

    // Drift correction: dead-locked without jarring jumps
    const drift = expectedSongTimeMs - this.smoothTimeMs;
    if (Math.abs(drift) > 250) {
      this.smoothTimeMs = expectedSongTimeMs;
    } else if (Math.abs(drift) > 45) {
      const alpha = Math.min(1, Math.max(0.08, dtMs / 120));
      this.smoothTimeMs += drift * alpha;
    } else {
      const alpha = Math.min(1, Math.max(0.03, dtMs / 350));
      this.smoothTimeMs += drift * alpha;
    }

    const ticksPerSongMs = (this.baseBpm / 60_000) * DEFAULT_TICKS_PER_BEAT;
    const rawTick = this.lastSongTick + (this.smoothTimeMs - this.lastSongTimeMs) * ticksPerSongMs;
    this.smoothTick = Math.max(0, rawTick);

    return {
      timeMs: Math.max(0, this.smoothTimeMs),
      tick: this.smoothTick,
    };
  }
}
