import {Platform} from 'react-native';
import convertToProxyURL from 'react-native-video-cache';
import type {BufferConfig, ReactVideoSource} from 'react-native-video';

export type PlaybackMode = 'vod' | 'live';
export type PlaybackRole = 'main' | 'trailer' | 'upcoming';

/** Trailers intentionally have no subtitle track or subtitle controls. */
export function shouldLoadSubtitles(
  role: PlaybackRole | undefined,
  contentType?: string,
): boolean {
  return role !== 'trailer' && contentType !== 'live';
}

/** Google IMA is reserved for free main-content playback, never previews/trailers. */
export function shouldAttachGoogleAd(
  vidClass: string | null | undefined,
  isMainContent: boolean,
): boolean {
  return isMainContent && (vidClass ?? '').trim().toLowerCase() === 'free';
}

/** Ignore native end callbacks emitted by IMA or before VOD metadata loads. */
export function shouldTreatPlaybackEndAsContentEnd(
  isAdPlaying: boolean,
  contentDurationSeconds: number,
): boolean {
  return !isAdPlaying && contentDurationSeconds > 0;
}

export function getYouTubeVideoId(uri: string): string | null {
  const match = uri.trim().match(
    /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/i,
  );
  return match?.[1] ?? null;
}

export function getYouTubeEmbedUrl(uri: string): string | null {
  const videoId = getYouTubeVideoId(uri);
  if (!videoId) {
    return null;
  }
  return `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&playsinline=1&controls=1&rel=0`;
}

/** Android ExoPlayer disk cache (MB). Global for the process; first positive value wins. */
const VOD_CACHE_SIZE_MB = 256;

export function isLiveNowPlayback(type?: string, isTime?: boolean): boolean {
  return type === 'live' && !!isTime;
}

export function getVodBufferConfig(): BufferConfig {
  return {
    minBufferMs: 15000,
    maxBufferMs: 50000,
    bufferForPlaybackMs: 2000,
    bufferForPlaybackAfterRebufferMs: 5000,
    backBufferDurationMs: 120000,
    maxHeapAllocationPercent: 0.4,
    minBufferMemoryReservePercent: 0.08,
    // Bias start toward a lower rung so first frame arrives sooner; ABR climbs after.
    initialBitrate: 1_500_000,
    cacheSizeMB: Platform.OS === 'android' ? VOD_CACHE_SIZE_MB : 0,
  };
}

export function getLiveBufferConfig(): BufferConfig {
  return {
    minBufferMs: 3000,
    maxBufferMs: 10000,
    bufferForPlaybackMs: 1500,
    bufferForPlaybackAfterRebufferMs: 2500,
    backBufferDurationMs: 0,
    cacheSizeMB: 0,
    initialBitrate: 1_200_000,
    live: {
      targetOffsetMs: 3500,
      minOffsetMs: 1500,
      maxOffsetMs: 8000,
      minPlaybackSpeed: 0.95,
      maxPlaybackSpeed: 1.05,
    },
  };
}

export function getBufferConfigForMode(mode: PlaybackMode): BufferConfig {
  return mode === 'live' ? getLiveBufferConfig() : getVodBufferConfig();
}

/** iOS AVPlayer preferred forward buffer (seconds). */
export function getPreferredForwardBufferDuration(mode: PlaybackMode): number {
  if (mode === 'live') return 3;
  // A long AVPlayer forward-buffer target delays the first frame noticeably
  // on slower connections. Four seconds retains rebuffer protection while
  // allowing iOS VOD/trailers to start promptly. Keep Android unchanged.
  return Platform.OS === 'ios' ? 4 : 12;
}

/**
 * Map Settings video_quality → maxBitRate (bps).
 * `automatic` / empty → Full HD ceiling while retaining adaptive playback.
 */
export function maxBitRateForQuality(quality?: string | null): number {
  const q = (quality ?? '').trim().toLowerCase();
  switch (q) {
    case '1080p':
      return 6_500_000;
    case '720p':
      return 3_500_000;
    case '480p':
      return 1_500_000;
    case 'automatic':
    case 'auto':
    case '':
      return 6_500_000;
    default:
      return 6_500_000;
  }
}

/** Cast receivers can only load public HTTP(S) artwork, not device-local URIs. */
export function normalizeCastImageUrl(uri?: string | null): string | undefined {
  let normalized = (uri ?? '').trim().replace(/&amp;/gi, '&');
  if (!normalized) return undefined;
  if (normalized.startsWith('//')) normalized = `https:${normalized}`;
  if (normalized.startsWith('http://')) {
    normalized = `https://${normalized.slice('http://'.length)}`;
  }
  if (!normalized.startsWith('https://')) return undefined;
  return normalized.replace(/ /g, '%20');
}

function isLocalUri(uri: string): boolean {
  return (
    uri.startsWith('file://') ||
    uri.startsWith('content://') ||
    uri.startsWith('/') ||
    uri.startsWith('asset://')
  );
}

export function isHlsPlaybackUri(uri: string): boolean {
  const normalized = uri.toLowerCase();
  return normalized.includes('.m3u8') || normalized.includes('/media/hls/');
}

/**
 * Resolve stream URI + buffer policy.
 * Live HLS must never go through react-native-video-cache.
 */
export function resolvePlaybackSource(
  uri: string,
  mode: PlaybackMode = 'vod',
): ReactVideoSource {
  if (!uri) {
    return {
      uri: '',
      bufferConfig: getBufferConfigForMode(mode),
      minLoadRetryCount: 5,
    };
  }

  if (mode === 'live') {
    return {
      uri,
      type: 'm3u8',
      shouldCache: false,
      bufferConfig: getLiveBufferConfig(),
      minLoadRetryCount: 5,
    };
  }

  if (isLocalUri(uri)) {
    return {
      uri,
      shouldCache: false,
      bufferConfig: getVodBufferConfig(),
      minLoadRetryCount: 5,
    };
  }

  if (isHlsPlaybackUri(uri)) {
    return {
      uri,
      type: 'm3u8',
      shouldCache: false,
      bufferConfig: getVodBufferConfig(),
      minLoadRetryCount: 5,
    };
  }

  return {
    // react-native-video-cache's local proxy is useful for ExoPlayer, but on
    // iOS it can interfere with AVPlayer range requests and video-track
    // readiness. AVPlayer already handles HTTP caching and adaptive loading.
    uri: Platform.OS === 'ios' ? uri : convertToProxyURL(uri),
    shouldCache: Platform.OS === 'android',
    bufferConfig: getVodBufferConfig(),
    minLoadRetryCount: 5,
  };
}
