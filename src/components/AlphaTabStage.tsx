import * as alphaTab from '@coderline/alphatab';
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import type { BarTickRange } from '../engine/practiceModels';
import { extractAllTrackTimelines } from '../music/playAlongExtractor';
import type { TrackCategory, TrackPlayAlongTimeline } from '../music/playAlongModels';
import type { ScrollingLayout, StoredScore } from '../storage/db';
import { resolveAlphaTabAssetPaths } from '../utils/alphaTabPaths';
import {
  getAlphaTabThemeResources,
  type ResolvedTheme,
  type StaveProfileKey,
} from '../utils/practiceLayout';

export interface AlphaTabTrackInfo {
  index: number;
  name: string;
  category: TrackCategory;
  stringCount?: number;
  isPercussion: boolean;
  isMuted: boolean;
  isSolo: boolean;
  volume: number;
}

export interface AlphaTabStageHandle {
  play: () => void;
  pause: () => void;
  playPause: () => void;
  stop: () => void;
  seekToTick: (tick: number) => void;
  setTrackMuted: (trackIndex: number, muted: boolean) => void;
  setTrackSolo: (trackIndex: number, solo: boolean) => void;
  setTrackVolume: (trackIndex: number, volume: number) => void;
  resetTrackMix: () => void;
}

interface AlphaTabStageProps {
  score: StoredScore | null;
  activeTrackIndex: number;
  staveProfile: StaveProfileKey;
  scrollingLayout: ScrollingLayout;
  scale?: number;
  isHybridFade?: boolean;
  resolvedTheme: ResolvedTheme;
  playbackSpeed: number;
  backingTrackVolume: number;
  highContrastStaff: boolean;
  isLooping: boolean;
  abLoopTickRange: [number, number] | null;
  onScoreLoaded: (info: {
    title: string;
    artist: string;
    bpm: number;
    tracks: AlphaTabTrackInfo[];
    barRanges: BarTickRange[];
    timelines: Record<number, TrackPlayAlongTimeline>;
  }) => void;
  onPlayerReady: (ready: boolean) => void;
  onPlayerStateChanged: (playing: boolean) => void;
  onPlayerFinished: () => void;
  onBarTapped: (barIndex: number) => void;
  onPositionChanged: (
    currentMs: number,
    endMs: number,
    currentTick: number,
    isSeek?: boolean,
    originalTempo?: number
  ) => void;
  onError: (msg: string) => void;
}

function mapStaveProfile(profile: StaveProfileKey): alphaTab.StaveProfile {
  switch (profile) {
    case 'SCORE':
      return alphaTab.StaveProfile.Score;
    case 'TAB':
      return alphaTab.StaveProfile.Tab;
    case 'SCORE_TAB':
    default:
      return alphaTab.StaveProfile.ScoreTab;
  }
}

export const AlphaTabStage = forwardRef<AlphaTabStageHandle, AlphaTabStageProps>(
  function AlphaTabStage(
    {
      score,
      activeTrackIndex,
      staveProfile,
      scrollingLayout,
      scale = 1.0,
      isHybridFade = false,
      resolvedTheme,
      playbackSpeed,
      backingTrackVolume,
      highContrastStaff,
      isLooping,
      abLoopTickRange,
      onScoreLoaded,
      onPlayerReady,
      onPlayerStateChanged,
      onPlayerFinished,
      onBarTapped,
      onPositionChanged,
      onError,
    },
    ref
  ) {
    const scrollRef = useRef<HTMLDivElement | null>(null);
    const containerRef = useRef<HTMLDivElement | null>(null);
    const apiRef = useRef<alphaTab.AlphaTabApi | null>(null);
    const loadedScoreIdRef = useRef<string | null>(null);

    const callbacksRef = useRef({
      onScoreLoaded,
      onPlayerReady,
      onPlayerStateChanged,
      onPlayerFinished,
      onBarTapped,
      onPositionChanged,
      onError,
    });
    callbacksRef.current = {
      onScoreLoaded,
      onPlayerReady,
      onPlayerStateChanged,
      onPlayerFinished,
      onBarTapped,
      onPositionChanged,
      onError,
    };

    useImperativeHandle(ref, () => ({
      play: () => apiRef.current?.play(),
      pause: () => apiRef.current?.pause(),
      playPause: () => apiRef.current?.playPause(),
      stop: () => apiRef.current?.stop(),
      seekToTick: (tick: number) => {
        if (apiRef.current) apiRef.current.tickPosition = Math.max(0, tick);
      },
      setTrackMuted: (trackIndex: number, muted: boolean) => {
        const api = apiRef.current;
        const track = api?.score?.tracks[trackIndex];
        if (api && track) api.changeTrackMute([track], muted);
      },
      setTrackSolo: (trackIndex: number, solo: boolean) => {
        const api = apiRef.current;
        const track = api?.score?.tracks[trackIndex];
        if (api && track) api.changeTrackSolo([track], solo);
      },
      setTrackVolume: (trackIndex: number, volume: number) => {
        const api = apiRef.current;
        const track = api?.score?.tracks[trackIndex];
        if (api && track) api.changeTrackVolume([track], Math.max(0, Math.min(1.5, volume)));
      },
      resetTrackMix: () => {
        const api = apiRef.current;
        const tracks = api?.score?.tracks;
        if (!api || !tracks) return;
        api.changeTrackMute(tracks, false);
        api.changeTrackSolo(tracks, false);
        api.changeTrackVolume(tracks, 1.0);
      },
    }));

    useEffect(() => {
      const el = containerRef.current;
      const scrollEl = scrollRef.current;
      if (!el || !scrollEl) return;

      const assetPaths = resolveAlphaTabAssetPaths(import.meta.env.BASE_URL);
      const initialResources = getAlphaTabThemeResources(resolvedTheme, isHybridFade, highContrastStaff);
      const api = new alphaTab.AlphaTabApi(el, {
        core: {
          fontDirectory: assetPaths.fontDirectory,
          useWorkers: true,
        },
        player: {
          enablePlayer: true,
          soundFont: assetPaths.soundFont,
          enableCursor: true,
          enableUserInteraction: true,
          scrollElement: scrollEl,
          scrollMode: alphaTab.ScrollMode.Continuous,
        },
        display: {
          staveProfile: mapStaveProfile(staveProfile),
          layoutMode: scrollingLayout === 'HORIZONTAL' ? alphaTab.LayoutMode.Horizontal : alphaTab.LayoutMode.Page,
          scale,
          resources: initialResources,
        },
      });
      apiRef.current = api;

      api.scoreLoaded.on((loaded) => {
        const timelines = extractAllTrackTimelines(loaded);
        const barRanges: BarTickRange[] = loaded.masterBars.map((mb) => {
          const start = mb.start;
          const dur = Math.max(1, mb.calculateDuration(false));
          return {
            barIndex: mb.index,
            barNumber: mb.index + 1,
            startTick: start,
            endTick: start + dur,
          };
        });
        const tracks: AlphaTabTrackInfo[] = loaded.tracks.map((t) => ({
          index: t.index,
          name: t.name || `Track ${t.index + 1}`,
          category: timelines[t.index]?.category ?? (t.isPercussion ? 'DRUMS' : 'GUITAR'),
          stringCount: timelines[t.index]?.fretboard?.stringCount,
          isPercussion: t.isPercussion,
          isMuted: false,
          isSolo: false,
          volume: 1.0,
        }));
        callbacksRef.current.onScoreLoaded({
          title: loaded.title || 'Untitled Score',
          artist: loaded.artist || '',
          bpm: loaded.tempo || 100,
          tracks,
          barRanges,
          timelines,
        });
      });

      api.playerReady.on(() => callbacksRef.current.onPlayerReady(true));
      api.playerStateChanged.on((e) => {
        callbacksRef.current.onPlayerStateChanged(e.state === alphaTab.synth.PlayerState.Playing);
      });
      api.playerFinished.on(() => {
        callbacksRef.current.onPlayerFinished();
      });
      api.beatMouseDown.on((beat) => {
        const barIdx = beat?.voice?.bar?.index;
        if (typeof barIdx === 'number') {
          callbacksRef.current.onBarTapped(barIdx);
        }
      });
      api.playerPositionChanged.on((e) => {
        callbacksRef.current.onPositionChanged(
          e.currentTime,
          e.endTime,
          e.currentTick,
          e.isSeek,
          e.originalTempo
        );
      });
      api.error.on((err) => {
        callbacksRef.current.onError(err instanceof Error ? err.message : String(err));
      });

      return () => {
        api.destroy();
        apiRef.current = null;
        loadedScoreIdRef.current = null;
      };
    }, []);

    useEffect(() => {
      const api = apiRef.current;
      if (!api || !score || loadedScoreIdRef.current === score.id) return;
      loadedScoreIdRef.current = score.id;
      onPlayerReady(false);
      if (score.fileBytes) {
        api.load(new Uint8Array(score.fileBytes));
      } else if (score.alphaTex) {
        api.tex(score.alphaTex);
      }
    }, [score, onPlayerReady]);

    useEffect(() => {
      if (apiRef.current) apiRef.current.playbackSpeed = Math.max(0.1, Math.min(1.5, playbackSpeed));
    }, [playbackSpeed]);

    useEffect(() => {
      if (apiRef.current) apiRef.current.masterVolume = Math.max(0, Math.min(1, backingTrackVolume));
    }, [backingTrackVolume]);

    useEffect(() => {
      if (apiRef.current) apiRef.current.isLooping = isLooping;
    }, [isLooping]);

    useEffect(() => {
      const api = apiRef.current;
      if (!api) return;
      api.playbackRange = abLoopTickRange
        ? { startTick: abLoopTickRange[0], endTick: abLoopTickRange[1] }
        : null;
    }, [abLoopTickRange]);

    useEffect(() => {
      const api = apiRef.current;
      if (!api) return;
      const savedTick = api.tickPosition;
      const resources = getAlphaTabThemeResources(resolvedTheme, isHybridFade, highContrastStaff);
      api.settings.display.staveProfile = mapStaveProfile(staveProfile);
      api.settings.display.layoutMode =
        scrollingLayout === 'HORIZONTAL' ? alphaTab.LayoutMode.Horizontal : alphaTab.LayoutMode.Page;
      api.settings.display.scale = scale;
      api.settings.player.scrollMode = alphaTab.ScrollMode.Continuous;
      api.settings.fillFromJson({ display: { resources } });
      api.updateSettings();
      if (api.score) {
        api.render();
        if (savedTick > 0 && api.tickPosition === 0) {
          api.tickPosition = savedTick;
        }
      }
    }, [staveProfile, scrollingLayout, scale, isHybridFade, resolvedTheme, highContrastStaff]);

    useEffect(() => {
      const api = apiRef.current;
      const track = api?.score?.tracks[activeTrackIndex];
      if (!api || !track) return;
      api.renderTracks([track]);
    }, [activeTrackIndex]);

    return (
      <div
        className={`alphatab-scroll ${isHybridFade ? 'alphatab-scroll--hybrid' : ''}`}
        ref={scrollRef}
        style={{
          background: isHybridFade ? 'transparent' : (highContrastStaff ? '#FFFFFF' : '#F4F6FA'),
          filter: !isHybridFade && highContrastStaff ? 'contrast(1.12)' : undefined,
        }}
      >
        <div ref={containerRef} />
      </div>
    );
  }
);
