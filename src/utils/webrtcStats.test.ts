import test from 'node:test';
import assert from 'node:assert/strict';
import { formatBitrate, parseRtcStats } from './webrtcStats';

test('parseRtcStats extracts inbound video resolution, fps, rtt, and bitrate delta', () => {
  const entries = [
    {
      type: 'inbound-rtp',
      kind: 'video',
      frameWidth: 1920,
      frameHeight: 1080,
      framesPerSecond: 29.6,
      bytesReceived: 1_500_000,
      timestamp: 3000,
    },
    {
      type: 'candidate-pair',
      nominated: true,
      state: 'succeeded',
      currentRoundTripTime: 0.042,
    },
  ];

  const { stats, nextSample } = parseRtcStats(entries, 'inbound', {
    bytes: 1_000_000,
    timestampMs: 1000,
  });

  assert.equal(stats.width, 1920);
  assert.equal(stats.height, 1080);
  assert.equal(stats.fps, 30);
  assert.equal(stats.rttMs, 42);
  // 500,000 bytes * 8 = 4,000,000 bits / 2s = 2000 kbps
  assert.equal(stats.bitrateKbps, 2000);
  assert.deepEqual(nextSample, { bytes: 1_500_000, timestampMs: 3000 });
});

test('parseRtcStats returns null bitrate on first sample and handles empty reports', () => {
  const { stats } = parseRtcStats(
    [
      {
        type: 'outbound-rtp',
        kind: 'video',
        frameWidth: 1280,
        frameHeight: 720,
        bytesSent: 50_000,
        timestamp: 1000,
      },
    ],
    'outbound',
    null
  );

  assert.equal(stats.width, 1280);
  assert.equal(stats.height, 720);
  assert.equal(stats.bitrateKbps, null);
  assert.equal(stats.rttMs, null);
});

test('formatBitrate formats kbps and Mbps cleanly', () => {
  assert.equal(formatBitrate(null), '—');
  assert.equal(formatBitrate(650), '650 kbps');
  assert.equal(formatBitrate(1850), '1.9 Mbps');
});
