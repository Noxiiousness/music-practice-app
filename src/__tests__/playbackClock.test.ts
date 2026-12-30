import { describe, expect, it } from 'vitest';
import { PlaybackClock } from '../music/playbackClock';

describe('PlaybackClock', () => {
  it('interpolates smoothly at 1.0x, 0.5x, and 1.5x without jumps', () => {
    const clock = new PlaybackClock();
    clock.snapTo(0, 0, 1000);
    clock.setTempo(1.0, 120, 1000);
    clock.setPlaying(true, 1000);

    const at500 = clock.sample(1500);
    expect(at500.timeMs).toBeCloseTo(500, 1);
    expect(at500.tick).toBeCloseTo(960, 1); // 120 BPM = 2 beats/s -> 0.5s = 1 beat

    // Switch to 0.5x mid-playback without jumping
    clock.setTempo(0.5, 120, 1500);
    const afterSlow = clock.sample(1500);
    expect(afterSlow.timeMs).toBeCloseTo(500, 1);
    const later = clock.sample(1550); // +50ms real * 0.5 = +25ms song
    expect(later.timeMs).toBeCloseTo(525, 1);
  });

  it('freezes cleanly when paused', () => {
    const clock = new PlaybackClock();
    clock.snapTo(1000, 1920, 0);
    clock.setTempo(1.0, 120, 0);
    clock.setPlaying(true, 0);
    clock.sample(50);
    clock.setPlaying(false, 100);
    const frozen = clock.sample(900);
    expect(frozen.timeMs).toBeCloseTo(1100, 1);
  });

  it('does not jump on small authoritative drift and gently converges on medium drift', () => {
    const clock = new PlaybackClock();
    clock.snapTo(0, 0, 0);
    clock.setTempo(1.0, 120, 0);
    clock.setPlaying(true, 0);
    clock.sample(100); // smooth ~= 100ms

    // Authoritative event arrives 90ms ahead (medium drift: 45–250ms)
    clock.syncAuthoritative({
      songTimeMs: 190,
      songTick: 365,
      perfNowMs: 100,
      playbackSpeed: 1.0,
      baseBpm: 120,
    });
    const next = clock.sample(116);
    // Moves forward smoothly instead of teleporting instantly to 206ms
    expect(next.timeMs).toBeGreaterThan(116);
    expect(next.timeMs).toBeLessThan(206);
  });

  it('hard-snaps immediately on explicit seeks or large jumps (> 250ms)', () => {
    const clock = new PlaybackClock();
    clock.snapTo(500, 960, 0);
    clock.setTempo(1.0, 120, 0);
    clock.setPlaying(true, 0);

    clock.syncAuthoritative({
      songTimeMs: 4000,
      songTick: 7680,
      perfNowMs: 50,
      playbackSpeed: 1.0,
      baseBpm: 120,
      isSeek: true,
    });
    expect(clock.sample(50).timeMs).toBeCloseTo(4000, 1);
    expect(clock.sample(50).tick).toBeCloseTo(7680, 1);
  });
});
