import { useEffect, useRef } from 'react';
import type {
  AnnotationColor,
  AnnotationStroke,
  AnnotationTool,
  LaserPointerState,
  NormalizedPoint,
} from '../types/session';
import {
  STROKE_TTL_MS,
  computeAnnotationOpacity,
  getRenderedVideoRect,
  normalizePointInRect,
  shouldAppendStrokePoint,
} from '../utils/annotations';
import { createMessageId } from '../utils/sessionUtils';

interface AnnotationOverlayProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  fitMode: 'contain' | 'original';
  tool: AnnotationTool;
  color: AnnotationColor;
  interactive: boolean;
  laserPointer: LaserPointerState | null;
  annotations: AnnotationStroke[];
  onLaserMove?: (x: number, y: number, color: AnnotationColor, pulse?: boolean) => void;
  onStrokeComplete?: (stroke: AnnotationStroke) => void;
}

export function AnnotationOverlay({
  videoRef,
  fitMode,
  tool,
  color,
  interactive,
  laserPointer,
  annotations,
  onLaserMove,
  onStrokeComplete,
}: AnnotationOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const draftStrokeRef = useRef<NormalizedPoint[] | null>(null);
  const lastLaserEmitRef = useRef<number>(0);

  const laserRef = useRef(laserPointer);
  const annotationsRef = useRef(annotations);
  const colorRef = useRef(color);
  const fitModeRef = useRef(fitMode);

  useEffect(() => {
    laserRef.current = laserPointer;
  }, [laserPointer]);
  useEffect(() => {
    annotationsRef.current = annotations;
  }, [annotations]);
  useEffect(() => {
    colorRef.current = color;
  }, [color]);
  useEffect(() => {
    fitModeRef.current = fitMode;
  }, [fitMode]);

  useEffect(() => {
    let rafId = 0;

    const drawFrame = () => {
      const canvas = canvasRef.current;
      const video = videoRef.current;
      if (!canvas || !video) {
        rafId = window.requestAnimationFrame(drawFrame);
        return;
      }

      const dpr = window.devicePixelRatio || 1;
      const cssW = canvas.clientWidth;
      const cssH = canvas.clientHeight;
      if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        rafId = window.requestAnimationFrame(drawFrame);
        return;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cssW, cssH);

      const rect = getRenderedVideoRect(
        cssW,
        cssH,
        video.videoWidth,
        video.videoHeight,
        fitModeRef.current
      );
      const now = Date.now();

      const drawStrokePoints = (
        points: NormalizedPoint[],
        strokeColor: string,
        opacity: number
      ) => {
        if (points.length === 0 || opacity <= 0) return;
        ctx.save();
        ctx.globalAlpha = opacity;
        ctx.strokeStyle = strokeColor;
        ctx.fillStyle = strokeColor;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = Math.max(3, Math.min(6, rect.width * 0.004));

        if (points.length === 1) {
          const px = rect.left + points[0].x * rect.width;
          const py = rect.top + points[0].y * rect.height;
          ctx.beginPath();
          ctx.arc(px, py, ctx.lineWidth * 0.65, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.beginPath();
          points.forEach((p, idx) => {
            const px = rect.left + p.x * rect.width;
            const py = rect.top + p.y * rect.height;
            if (idx === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          });
          ctx.stroke();
        }
        ctx.restore();
      };

      // Render active fading strokes
      for (const stroke of annotationsRef.current) {
        const opacity = computeAnnotationOpacity(stroke.createdAt, stroke.expiresAt, now);
        if (opacity > 0) {
          drawStrokePoints(stroke.points, stroke.color, opacity);
        }
      }

      // Render active in-progress stroke
      if (draftStrokeRef.current && draftStrokeRef.current.length > 0) {
        drawStrokePoints(draftStrokeRef.current, colorRef.current, 1);
      }

      // Render laser pointer dot + pulse ring
      const laser = laserRef.current;
      if (laser && laser.expiresAt > now) {
        const opacity = computeAnnotationOpacity(laser.updatedAt, laser.expiresAt, now);
        const px = rect.left + laser.x * rect.width;
        const py = rect.top + laser.y * rect.height;
        const ageMs = now - laser.updatedAt;

        ctx.save();
        ctx.globalAlpha = opacity;

        // Outer soft halo
        ctx.beginPath();
        ctx.fillStyle = laser.color;
        ctx.globalAlpha = opacity * 0.25;
        ctx.arc(px, py, 16, 0, Math.PI * 2);
        ctx.fill();

        // Click pulse ring
        if (laser.pulse && ageMs < 650) {
          const progress = ageMs / 650;
          ctx.beginPath();
          ctx.globalAlpha = opacity * (1 - progress);
          ctx.strokeStyle = laser.color;
          ctx.lineWidth = 2.5;
          ctx.arc(px, py, 10 + progress * 28, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Core crisp dot
        ctx.beginPath();
        ctx.globalAlpha = opacity;
        ctx.fillStyle = laser.color;
        ctx.arc(px, py, 6, 0, Math.PI * 2);
        ctx.fill();

        ctx.beginPath();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.75;
        ctx.arc(px, py, 6, 0, Math.PI * 2);
        ctx.stroke();

        ctx.restore();
      }

      ctx.restore();
      rafId = window.requestAnimationFrame(drawFrame);
    };

    rafId = window.requestAnimationFrame(drawFrame);
    return () => window.cancelAnimationFrame(rafId);
  }, [videoRef]);

  const getVideoNormalizedPoint = (clientX: number, clientY: number): NormalizedPoint | null => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return null;
    const bounds = canvas.getBoundingClientRect();
    const localRect = getRenderedVideoRect(
      bounds.width,
      bounds.height,
      video.videoWidth,
      video.videoHeight,
      fitMode
    );
    return normalizePointInRect(clientX, clientY, {
      left: bounds.left + localRect.left,
      top: bounds.top + localRect.top,
      width: localRect.width,
      height: localRect.height,
    });
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!interactive || tool === 'none') return;
    const point = getVideoNormalizedPoint(event.clientX, event.clientY);
    if (!point) return;

    if (tool === 'laser') {
      onLaserMove?.(point.x, point.y, color, true);
      return;
    }

    if (tool === 'draw') {
      event.currentTarget.setPointerCapture(event.pointerId);
      draftStrokeRef.current = [point];
    }
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!interactive || tool === 'none') return;
    const point = getVideoNormalizedPoint(event.clientX, event.clientY);
    if (!point) return;

    if (tool === 'laser') {
      const now = Date.now();
      if (now - lastLaserEmitRef.current >= 40) {
        lastLaserEmitRef.current = now;
        onLaserMove?.(point.x, point.y, color, false);
      }
      return;
    }

    if (tool === 'draw' && draftStrokeRef.current) {
      const last = draftStrokeRef.current[draftStrokeRef.current.length - 1];
      if (shouldAppendStrokePoint(last, point)) {
        draftStrokeRef.current = [...draftStrokeRef.current, point];
      }
    }
  };

  const finishStroke = () => {
    if (!draftStrokeRef.current) return;
    const points = draftStrokeRef.current;
    draftStrokeRef.current = null;
    if (points.length === 0) return;

    const now = Date.now();
    onStrokeComplete?.({
      id: createMessageId(),
      color,
      points,
      createdAt: now,
      expiresAt: now + STROKE_TTL_MS,
    });
  };

  const isPointerActive = interactive && tool !== 'none';

  return (
    <canvas
      ref={canvasRef}
      data-testid="annotation-overlay"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishStroke}
      onPointerCancel={finishStroke}
      onPointerLeave={finishStroke}
      className={`absolute inset-0 h-full w-full ${
        isPointerActive
          ? tool === 'laser'
            ? 'pointer-events-auto cursor-crosshair'
            : 'pointer-events-auto cursor-crosshair touch-none'
          : 'pointer-events-none'
      }`}
    />
  );
}
