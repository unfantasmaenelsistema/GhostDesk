import type { AnnotationStroke, LaserPointerState, NormalizedPoint } from '../types/session';

export const LASER_TTL_MS = 1800;
export const STROKE_TTL_MS = 4500;
export const MAX_ACTIVE_STROKES = 40;

export function clampNormalized(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export function normalizePointInRect(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number }
): NormalizedPoint | null {
  if (rect.width <= 0 || rect.height <= 0) return null;
  const x = (clientX - rect.left) / rect.width;
  const y = (clientY - rect.top) / rect.height;
  if (x < 0 || x > 1 || y < 0 || y > 1) return null;
  return { x: clampNormalized(x), y: clampNormalized(y) };
}

export function shouldAppendStrokePoint(
  lastPoint: NormalizedPoint | undefined,
  nextPoint: NormalizedPoint,
  minDistance = 0.004
): boolean {
  if (!lastPoint) return true;
  const dx = nextPoint.x - lastPoint.x;
  const dy = nextPoint.y - lastPoint.y;
  return Math.hypot(dx, dy) >= minDistance;
}

export function pruneExpiredStrokes(
  strokes: AnnotationStroke[],
  now: number
): AnnotationStroke[] {
  return strokes.filter((stroke) => stroke.expiresAt > now).slice(-MAX_ACTIVE_STROKES);
}

export function computeAnnotationOpacity(
  createdAt: number,
  expiresAt: number,
  now: number
): number {
  if (now >= expiresAt) return 0;
  const duration = Math.max(1, expiresAt - createdAt);
  const remaining = expiresAt - now;
  const ratio = remaining / duration;
  // Keep crisp for first 60% of lifetime, then fade smoothly
  if (ratio >= 0.4) return 1;
  return Math.max(0, Math.min(1, ratio / 0.4));
}

export function isLaserActive(laser: LaserPointerState | null, now: number): boolean {
  return Boolean(laser && laser.expiresAt > now);
}

/**
 * Calculates the exact displayed video rectangle inside a container
 * when using `object-contain` or `original` sizing.
 */
export function getRenderedVideoRect(
  containerWidth: number,
  containerHeight: number,
  videoWidth: number,
  videoHeight: number,
  fitMode: 'contain' | 'original'
): { left: number; top: number; width: number; height: number } {
  if (containerWidth <= 0 || containerHeight <= 0) {
    return { left: 0, top: 0, width: 0, height: 0 };
  }
  if (videoWidth <= 0 || videoHeight <= 0) {
    return { left: 0, top: 0, width: containerWidth, height: containerHeight };
  }
  if (fitMode === 'original') {
    return { left: 0, top: 0, width: videoWidth, height: videoHeight };
  }
  const containerRatio = containerWidth / containerHeight;
  const videoRatio = videoWidth / videoHeight;
  if (videoRatio > containerRatio) {
    const width = containerWidth;
    const height = width / videoRatio;
    const top = (containerHeight - height) / 2;
    return { left: 0, top, width, height };
  }
  const height = containerHeight;
  const width = height * videoRatio;
  const left = (containerWidth - width) / 2;
  return { left, top: 0, width, height };
}

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 3;

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return MIN_ZOOM;
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(zoom * 100) / 100));
}

export function clampPan(
  panX: number,
  panY: number,
  containerWidth: number,
  containerHeight: number,
  zoom: number
): { x: number; y: number } {
  if (zoom <= 1 || containerWidth <= 0 || containerHeight <= 0) {
    return { x: 0, y: 0 };
  }
  const maxOffsetX = (containerWidth * (zoom - 1)) / 2;
  const maxOffsetY = (containerHeight * (zoom - 1)) / 2;
  return {
    x: Math.min(maxOffsetX, Math.max(-maxOffsetX, panX)),
    y: Math.min(maxOffsetY, Math.max(-maxOffsetY, panY)),
  };
}
