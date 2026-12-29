import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAnnotationOpacity,
  getRenderedVideoRect,
  normalizePointInRect,
  pruneExpiredStrokes,
  shouldAppendStrokePoint,
} from './annotations';

test('normalizePointInRect clamps inside frame and rejects outside points', () => {
  const rect = { left: 100, top: 50, width: 200, height: 100 };
  assert.deepEqual(normalizePointInRect(200, 100, rect), { x: 0.5, y: 0.5 });
  assert.deepEqual(normalizePointInRect(100, 50, rect), { x: 0, y: 0 });
  assert.deepEqual(normalizePointInRect(300, 150, rect), { x: 1, y: 1 });
  assert.equal(normalizePointInRect(50, 100, rect), null);
  assert.equal(normalizePointInRect(200, 200, rect), null);
});

test('shouldAppendStrokePoint filters tiny duplicate jitter', () => {
  assert.equal(shouldAppendStrokePoint(undefined, { x: 0.2, y: 0.3 }), true);
  assert.equal(shouldAppendStrokePoint({ x: 0.2, y: 0.3 }, { x: 0.201, y: 0.301 }), false);
  assert.equal(shouldAppendStrokePoint({ x: 0.2, y: 0.3 }, { x: 0.22, y: 0.3 }), true);
});

test('pruneExpiredStrokes and computeAnnotationOpacity fade smoothly', () => {
  const strokes = [
    { id: 'old', color: '#22d3ee' as const, points: [], createdAt: 0, expiresAt: 1000 },
    { id: 'fresh', color: '#34d399' as const, points: [], createdAt: 1000, expiresAt: 5000 },
  ];
  assert.equal(pruneExpiredStrokes(strokes, 2000).length, 1);
  assert.equal(pruneExpiredStrokes(strokes, 2000)[0].id, 'fresh');

  assert.equal(computeAnnotationOpacity(0, 1000, 200), 1);
  assert.equal(computeAnnotationOpacity(0, 1000, 800), 0.5);
  assert.equal(computeAnnotationOpacity(0, 1000, 1100), 0);
});

test('getRenderedVideoRect computes exact object-contain letterbox geometry', () => {
  const wideInSquare = getRenderedVideoRect(800, 800, 1600, 800, 'contain');
  assert.deepEqual(wideInSquare, { left: 0, top: 200, width: 800, height: 400 });

  const tallInWide = getRenderedVideoRect(1000, 500, 500, 500, 'contain');
  assert.deepEqual(tallInWide, { left: 250, top: 0, width: 500, height: 500 });

  const original = getRenderedVideoRect(800, 600, 1920, 1080, 'original');
  assert.deepEqual(original, { left: 0, top: 0, width: 1920, height: 1080 });
});
