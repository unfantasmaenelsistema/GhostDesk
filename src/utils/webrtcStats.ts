import type { VideoQualityPreset, WebRtcStatsSnapshot } from '../types/session';

export interface QualityPresetConfig {
  id: VideoQualityPreset;
  label: string;
  shortLabel: string;
  maxBitrate: number; // bps
  maxFramerate: number;
  degradationPreference: RTCDegradationPreference;
  description: string;
}

export const QUALITY_PRESETS: Record<VideoQualityPreset, QualityPresetConfig> = {
  saver: {
    id: 'saver',
    label: 'Ahorro de datos',
    shortLabel: 'Ahorro',
    maxBitrate: 700_000,
    maxFramerate: 15,
    degradationPreference: 'maintain-framerate',
    description: 'Ideal para conexiones lentas o móviles.',
  },
  balanced: {
    id: 'balanced',
    label: 'Equilibrada',
    shortLabel: 'Equilibrada',
    maxBitrate: 1_800_000,
    maxFramerate: 24,
    degradationPreference: 'balanced',
    description: 'Buen equilibrio entre fluidez y texto nítido.',
  },
  sharp: {
    id: 'sharp',
    label: 'Nitidez máxima',
    shortLabel: 'Nitidez',
    maxBitrate: 4_000_000,
    maxFramerate: 30,
    degradationPreference: 'maintain-resolution',
    description: 'Prioriza la legibilidad de texto pequeño y código.',
  },
};

export const EMPTY_STATS: WebRtcStatsSnapshot = {
  width: null,
  height: null,
  fps: null,
  rttMs: null,
  bitrateKbps: null,
};

export interface PreviousByteSample {
  bytes: number;
  timestampMs: number;
}

interface StatEntryLike {
  type?: string;
  kind?: string;
  mediaType?: string;
  frameWidth?: number;
  frameHeight?: number;
  framesPerSecond?: number;
  bytesReceived?: number;
  bytesSent?: number;
  timestamp?: number;
  state?: string;
  nominated?: boolean;
  currentRoundTripTime?: number;
}

/**
 * Parses a WebRTC RTCStatsReport-compatible iterable into clean real metrics.
 */
export function parseRtcStats(
  entries: Iterable<StatEntryLike>,
  direction: 'inbound' | 'outbound',
  previousSample: PreviousByteSample | null
): { stats: WebRtcStatsSnapshot; nextSample: PreviousByteSample | null } {
  const targetType = direction === 'inbound' ? 'inbound-rtp' : 'outbound-rtp';
  let width: number | null = null;
  let height: number | null = null;
  let fps: number | null = null;
  let rttMs: number | null = null;
  let bitrateKbps: number | null = null;
  let nextSample: PreviousByteSample | null = previousSample;

  for (const report of entries) {
    if (!report || typeof report !== 'object') continue;

    if (
      report.type === targetType &&
      (report.kind === 'video' || report.mediaType === 'video')
    ) {
      if (typeof report.frameWidth === 'number' && report.frameWidth > 0) {
        width = report.frameWidth;
      }
      if (typeof report.frameHeight === 'number' && report.frameHeight > 0) {
        height = report.frameHeight;
      }
      if (typeof report.framesPerSecond === 'number' && Number.isFinite(report.framesPerSecond)) {
        fps = Math.round(report.framesPerSecond);
      }

      const bytes = direction === 'inbound' ? report.bytesReceived : report.bytesSent;
      const timestamp = report.timestamp;
      if (typeof bytes === 'number' && typeof timestamp === 'number') {
        if (
          previousSample &&
          timestamp > previousSample.timestampMs &&
          bytes >= previousSample.bytes
        ) {
          const dtSec = (timestamp - previousSample.timestampMs) / 1000;
          const dBits = (bytes - previousSample.bytes) * 8;
          bitrateKbps = Math.round(dBits / dtSec / 1000);
        }
        nextSample = { bytes, timestampMs: timestamp };
      }
    }

    if (
      report.type === 'candidate-pair' &&
      (report.nominated || report.state === 'succeeded') &&
      typeof report.currentRoundTripTime === 'number' &&
      Number.isFinite(report.currentRoundTripTime)
    ) {
      const candidateRtt = Math.round(report.currentRoundTripTime * 1000);
      if (report.nominated || rttMs === null) {
        rttMs = candidateRtt;
      }
    }
  }

  return {
    stats: { width, height, fps, rttMs, bitrateKbps },
    nextSample,
  };
}

export function formatBitrate(kbps: number | null): string {
  if (kbps === null || !Number.isFinite(kbps)) return '—';
  if (kbps >= 1000) return `${(kbps / 1000).toFixed(1)} Mbps`;
  return `${Math.max(0, Math.round(kbps))} kbps`;
}
