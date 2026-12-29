import type { AnnotationColor, DataMessage, NormalizedPoint } from '../types/session';
import { STROKE_TTL_MS, clampNormalized } from './annotations';
import { FILE_CHUNK_SIZE_BYTES, validateFileSize } from './sessionUtils';

/**
 * Todo lo que llega por el canal de datos lo escribe el otro navegador, que puede
 * no estar ejecutando GhostDesk. Aquí se valida antes de tocar el estado de la app.
 */

export const MAX_CHAT_LENGTH = 10_000;
export const MAX_STROKE_POINTS = 2_000;

const COLORS: readonly AnnotationColor[] = ['#22d3ee', '#34d399', '#fb7185', '#fbbf24'];

// Caracteres de control y marcas de dirección (permiten disfrazar «exe.txt»)
const UNSAFE_CHARS = /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;

export function cleanLabel(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(UNSAFE_CHARS, '').trim().slice(0, maxLength);
}

export function cleanFileName(value: unknown): string {
  return cleanLabel(value, 200).replace(/[\\/]/g, '_') || 'archivo';
}

export function expectedChunkCount(size: number): number {
  return Math.max(1, Math.ceil(size / FILE_CHUNK_SIZE_BYTES));
}

export function toArrayBuffer(value: unknown): ArrayBuffer | null {
  if (value instanceof ArrayBuffer) return value;
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength).slice().buffer;
  }
  return null;
}

function toColor(value: unknown): AnnotationColor {
  return COLORS.includes(value as AnnotationColor) ? (value as AnnotationColor) : COLORS[0];
}

function toPoint(value: unknown): NormalizedPoint | null {
  if (!value || typeof value !== 'object') return null;
  const { x, y } = value as Record<string, unknown>;
  if (typeof x !== 'number' || typeof y !== 'number') return null;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x: clampNormalized(x), y: clampNormalized(y) };
}

function toId(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 && value.length <= 100 ? value : null;
}

/**
 * Devuelve el mensaje ya saneado, o null si hay que descartarlo.
 * `remoteRole` es quien está al otro lado: el autor nunca se toma del mensaje.
 */
export function parseDataMessage(
  raw: unknown,
  remoteRole: 'host' | 'viewer',
  now: number = Date.now()
): DataMessage | null {
  if (!raw || typeof raw !== 'object') return null;
  const { type, payload } = raw as { type?: unknown; payload?: unknown };
  const p = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;

  switch (type) {
    case 'join-request':
      return { type, payload: { viewerName: cleanLabel(p.viewerName, 48) } };
    case 'join-accepted':
    case 'annotation-clear':
    case 'request-stream':
      return { type };
    case 'join-rejected':
      return { type, payload: { reason: p.reason === 'busy' ? 'busy' : 'host_declined' } };
    case 'chat': {
      const id = toId(p.id);
      if (!id || typeof p.text !== 'string' || !p.text.trim()) return null;
      return {
        type,
        payload: {
          id,
          sender: remoteRole,
          text: p.text.slice(0, MAX_CHAT_LENGTH),
          timestamp: now,
        },
      };
    }
    case 'mic-state':
      return { type, payload: { sender: remoteRole, enabled: p.enabled === true } };
    case 'recording-state':
      return { type, payload: { sender: remoteRole, active: p.active === true } };
    case 'screen-paused':
      return { type, payload: { paused: p.paused === true } };
    case 'laser-move': {
      const point = toPoint(p);
      if (!point) return null;
      return { type, payload: { ...point, color: toColor(p.color), pulse: p.pulse === true } };
    }
    case 'annotation-stroke': {
      const id = toId(p.id);
      if (!id || !Array.isArray(p.points)) return null;
      const points = p.points
        .slice(0, MAX_STROKE_POINTS)
        .map(toPoint)
        .filter((point): point is NormalizedPoint => point !== null);
      if (points.length === 0) return null;
      // La caducidad se cuenta con el reloj propio: los dos equipos pueden no ir en hora
      return {
        type,
        payload: {
          id,
          color: toColor(p.color),
          points,
          createdAt: now,
          expiresAt: now + STROKE_TTL_MS,
        },
      };
    }
    case 'file-start': {
      const id = toId(p.id);
      const size = p.size;
      if (!id || typeof size !== 'number' || !Number.isInteger(size)) return null;
      if (!validateFileSize(size).valid || p.totalChunks !== expectedChunkCount(size)) return null;
      return {
        type,
        payload: {
          id,
          name: cleanFileName(p.name),
          size,
          mimeType: cleanLabel(p.mimeType, 100),
          totalChunks: p.totalChunks,
          timestamp: now,
        },
      };
    }
    case 'file-chunk': {
      const id = toId(p.id);
      const chunk = toArrayBuffer(p.chunk);
      if (!id || !chunk || chunk.byteLength > FILE_CHUNK_SIZE_BYTES) return null;
      if (typeof p.index !== 'number' || !Number.isInteger(p.index) || p.index < 0) return null;
      return { type, payload: { id, index: p.index, chunk } };
    }
    case 'file-end': {
      const id = toId(p.id);
      return id ? { type, payload: { id } } : null;
    }
    case 'session-ended':
      return {
        type,
        payload: {
          sender: remoteRole,
          reason: p.reason === 'host_stopped' ? 'host_stopped' : 'manual',
        },
      };
    default:
      return null;
  }
}
