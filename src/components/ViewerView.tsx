import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Camera,
  Check,
  Circle,
  Clock,
  Eraser,
  EyeOff,
  FileDown,
  Keyboard,
  Loader2,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Minus,
  Monitor,
  MousePointer2,
  PanelRightOpen,
  PenTool,
  PhoneOff,
  Plus,
  Scan,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
} from 'lucide-react';
import type {
  AnnotationColor,
  AnnotationStroke,
  AnnotationTool,
  ChatMessage,
  ConnectionStatus,
  LaserPointerState,
  SessionError,
  SessionSummary,
  SharedFileItem,
  SidePanelTab,
  VideoFitMode,
  WebRtcStatsSnapshot,
} from '../types/session';
import {
  formatChatTranscript,
  formatDuration,
  normalizeSessionId,
} from '../utils/sessionUtils';
import { MAX_ZOOM, MIN_ZOOM, clampPan, clampZoom } from '../utils/annotations';
import { formatBitrate } from '../utils/webrtcStats';
import { loadViewerName, saveViewerName } from '../utils/sound';
import { AnnotationOverlay } from './AnnotationOverlay';
import { ErrorBanner } from './ErrorBanner';
import { ShortcutsModal } from './ShortcutsModal';
import { SidePanel, triggerTextDownload } from './SidePanel';

interface ViewerViewProps {
  sessionId: string;
  status: ConnectionStatus;
  isRemoteScreenPaused: boolean;
  isRemoteRecording: boolean;
  isRecording: boolean;
  recordingSeconds: number;
  isRecorderSupported: boolean;
  recorderError: string | null;
  isMicEnabled: boolean;
  isRemoteMicEnabled: boolean;
  isDataChannelOpen: boolean;
  remoteVideoStream: MediaStream | null;
  remoteAudioStream: MediaStream | null;
  messages: ChatMessage[];
  files: SharedFileItem[];
  privateNote: string;
  laserPointer: LaserPointerState | null;
  annotations: AnnotationStroke[];
  rtcStats: WebRtcStatsSnapshot;
  sessionDurationSec: number;
  lastSessionSummary: SessionSummary | null;
  soundEnabled: boolean;
  error: SessionError | null;
  statusNote: string;
  onGoHome: () => void;
  onConnect: (rawId: string, viewerName?: string) => void;
  onToggleMic: () => Promise<void>;
  onToggleSound: () => void;
  onStartRecording: () => void;
  onStopRecording: () => void;
  onClearRecorderError: () => void;
  onLaserMove: (x: number, y: number, color: AnnotationColor, pulse?: boolean) => void;
  onStrokeComplete: (stroke: AnnotationStroke) => void;
  onClearAnnotations: () => void;
  onDisconnect: () => void;
  onSendMessage: (text: string) => boolean;
  onSendFile: (file: File) => Promise<boolean>;
  onChangePrivateNote: (note: string) => void;
  onClearError: () => void;
  onClearSummary: () => void;
}

const STATUS_META: Record<ConnectionStatus, { label: string; dotClass: string; textClass: string }> = {
  idle: { label: 'Desconectado', dotClass: 'bg-slate-500', textClass: 'text-slate-300' },
  initializing: { label: 'Conectando', dotClass: 'bg-cyan-400', textClass: 'text-cyan-300' },
  waiting: { label: 'Conectando', dotClass: 'bg-cyan-400', textClass: 'text-cyan-300' },
  connecting: { label: 'Conectando', dotClass: 'bg-cyan-400', textClass: 'text-cyan-300' },
  'awaiting-approval': {
    label: 'Esperando aprobación',
    dotClass: 'bg-amber-400',
    textClass: 'text-amber-300',
  },
  connected: { label: 'Conectado P2P', dotClass: 'bg-emerald-400', textClass: 'text-emerald-300' },
  disconnected: { label: 'Desconectado', dotClass: 'bg-slate-500', textClass: 'text-slate-300' },
  error: { label: 'Desconectado', dotClass: 'bg-rose-500', textClass: 'text-rose-300' },
};

const ANNOTATION_COLORS: { value: AnnotationColor; label: string }[] = [
  { value: '#22d3ee', label: 'Cian' },
  { value: '#34d399', label: 'Esmeralda' },
  { value: '#fbbf24', label: 'Ámbar' },
  { value: '#fb7185', label: 'Coral' },
];

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export function ViewerView({
  sessionId,
  status,
  isRemoteScreenPaused,
  isRemoteRecording,
  isRecording,
  recordingSeconds,
  isRecorderSupported,
  recorderError,
  isMicEnabled,
  isRemoteMicEnabled,
  isDataChannelOpen,
  remoteVideoStream,
  remoteAudioStream,
  messages,
  files,
  privateNote,
  laserPointer,
  annotations,
  rtcStats,
  sessionDurationSec,
  lastSessionSummary,
  soundEnabled,
  error,
  statusNote,
  onGoHome,
  onConnect,
  onToggleMic,
  onToggleSound,
  onStartRecording,
  onStopRecording,
  onClearRecorderError,
  onLaserMove,
  onStrokeComplete,
  onClearAnnotations,
  onDisconnect,
  onSendMessage,
  onSendFile,
  onChangePrivateNote,
  onClearError,
  onClearSummary,
}: ViewerViewProps) {
  const [inputCode, setInputCode] = useState(sessionId || '');
  const [viewerName, setViewerName] = useState<string>(() => loadViewerName());
  const [fitMode, setFitMode] = useState<VideoFitMode>('contain');
  const [zoom, setZoom] = useState<number>(MIN_ZOOM);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);
  const [panelTab, setPanelTab] = useState<SidePanelTab>('chat');
  const [annotationTool, setAnnotationTool] = useState<AnnotationTool>('none');
  const [annotationColor, setAnnotationColor] = useState<AnnotationColor>('#22d3ee');
  const [showStats, setShowStats] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [snapshotSaved, setSnapshotSaved] = useState(false);
  const [seenMessages, setSeenMessages] = useState(0);
  const [seenFiles, setSeenFiles] = useState(0);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const panDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const isSessionStageActive = status === 'connected' || Boolean(remoteVideoStream);
  const isBusyConnecting = status === 'connecting' || status === 'awaiting-approval';
  const statusInfo = STATUS_META[status];
  const anyRecordingActive = isRecording || isRemoteRecording;

  const resetZoom = useCallback(() => {
    setZoom(MIN_ZOOM);
    setPan({ x: 0, y: 0 });
  }, []);

  const applyZoom = useCallback((nextZoom: number) => {
    const clamped = clampZoom(nextZoom);
    setZoom(clamped);
    if (clamped <= 1) {
      setPan({ x: 0, y: 0 });
      return;
    }
    const rect = viewportRef.current?.getBoundingClientRect();
    if (rect) {
      setPan((prev) => clampPan(prev.x, prev.y, rect.width, rect.height, clamped));
    }
  }, []);

  useEffect(() => {
    if (sessionId && !isSessionStageActive) {
      setInputCode(sessionId);
    }
  }, [sessionId, isSessionStageActive]);

  useEffect(() => {
    if (!remoteVideoStream) {
      resetZoom();
    }
  }, [remoteVideoStream, resetZoom]);

  useEffect(() => {
    if (panelOpen && panelTab === 'chat') {
      setSeenMessages(messages.length);
    }
  }, [panelOpen, panelTab, messages.length]);

  useEffect(() => {
    if (panelOpen && panelTab === 'files') {
      setSeenFiles(files.length);
    }
  }, [panelOpen, panelTab, files.length]);

  const unreadChatCount =
    panelOpen && panelTab === 'chat' ? 0 : Math.max(0, messages.length - seenMessages);
  const unreadFilesCount =
    panelOpen && panelTab === 'files' ? 0 : Math.max(0, files.length - seenFiles);
  const totalUnread = unreadChatCount + unreadFilesCount;

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = remoteVideoStream;
    }
  }, [remoteVideoStream]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.srcObject = remoteAudioStream;
    }
  }, [remoteAudioStream]);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  // Mouse wheel zoom on viewport (non-passive so preventDefault suppresses outer scroll)
  useEffect(() => {
    const el = viewportRef.current;
    if (!el || !remoteVideoStream || fitMode !== 'contain') return;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      const delta = event.deltaY < 0 ? 0.2 : -0.2;
      setZoom((prevZoom) => {
        const nextZoom = clampZoom(prevZoom + delta);
        if (nextZoom <= 1) {
          setPan({ x: 0, y: 0 });
        } else {
          const rect = el.getBoundingClientRect();
          setPan((prevPan) =>
            clampPan(prevPan.x, prevPan.y, rect.width, rect.height, nextZoom)
          );
        }
        return nextZoom;
      });
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [remoteVideoStream, fitMode]);

  const handleToggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement && stageRef.current?.requestFullscreen) {
        await stageRef.current.requestFullscreen();
      } else if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may be blocked by browser policy
    }
  }, []);

  // Keyboard shortcuts during active viewing session
  useEffect(() => {
    if (!isSessionStageActive) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === 'Escape') {
        setIsShortcutsOpen(false);
        setAnnotationTool('none');
        return;
      }
      if (isTypingTarget(event.target)) return;
      const key = event.key.toLowerCase();
      if (key === 'm') {
        event.preventDefault();
        void onToggleMic();
      } else if (key === 'f') {
        event.preventDefault();
        void handleToggleFullscreen();
      } else if (key === 'l') {
        event.preventDefault();
        setAnnotationTool((prev) => (prev === 'laser' ? 'none' : 'laser'));
      } else if (key === 'd') {
        event.preventDefault();
        setAnnotationTool((prev) => (prev === 'draw' ? 'none' : 'draw'));
      } else if (key === 'r') {
        event.preventDefault();
        resetZoom();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSessionStageActive, onToggleMic, handleToggleFullscreen, resetZoom]);

  const handlePanPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (zoom <= 1 || annotationTool !== 'none' || fitMode !== 'contain' || isRemoteScreenPaused) {
      return;
    }
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    panDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: pan.x,
      originY: pan.y,
    };
    setIsPanning(true);
  };

  const handlePanPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = panDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect) return;
    const nextX = drag.originX + (event.clientX - drag.startX);
    const nextY = drag.originY + (event.clientY - drag.startY);
    setPan(clampPan(nextX, nextY, rect.width, rect.height, zoom));
  };

  const handlePanPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = panDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Ignore release errors
    }
    panDragRef.current = null;
    setIsPanning(false);
  };

  const handleCaptureSnapshot = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth <= 0 || video.videoHeight <= 0) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/png');
    const link = document.createElement('a');
    const safeId = (sessionId || 'pantalla').toLowerCase().replace(/[^a-z0-9-]/g, '');
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    link.href = dataUrl;
    link.download = `ghostdesk-${safeId}-${stamp}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setSnapshotSaved(true);
    window.setTimeout(() => setSnapshotSaved(false), 1800);
  };

  const handleExportSummaryTranscript = () => {
    const content = formatChatTranscript(sessionId, messages, 'viewer');
    const safeId = (sessionId || 'sesion').toLowerCase().replace(/[^a-z0-9-]/g, '');
    triggerTextDownload(`ghostdesk-chat-${safeId}.txt`, content);
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    saveViewerName(viewerName);
    onConnect(inputCode, viewerName);
  };

  const canPan =
    fitMode === 'contain' && zoom > 1 && annotationTool === 'none' && !isRemoteScreenPaused;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <audio ref={audioRef} autoPlay playsInline className="hidden" />

      {!isSessionStageActive ? (
        /* Connect Form / Connecting / Awaiting Approval / Disconnected / Error */
        <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-6 py-10">
          <button
            type="button"
            onClick={onGoHome}
            className="mb-6 inline-flex w-fit items-center gap-1.5 text-sm text-slate-400 transition-colors hover:text-slate-100"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Volver al inicio</span>
          </button>

          <div className="rounded-xl border border-slate-800 bg-slate-900 p-6 sm:p-8">
            <div className="flex items-start justify-between gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-emerald-500/25 bg-emerald-500/10 text-emerald-400">
                <Monitor className="h-5 w-5" aria-hidden="true" />
              </div>
              <button
                type="button"
                onClick={onToggleSound}
                aria-label={soundEnabled ? 'Silenciar alertas sonoras' : 'Activar alertas sonoras'}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-800 bg-slate-950 text-slate-300 transition-colors hover:border-slate-700 hover:text-white"
              >
                {soundEnabled ? (
                  <Volume2 className="h-4 w-4 text-cyan-400" aria-hidden="true" />
                ) : (
                  <VolumeX className="h-4 w-4 text-slate-500" aria-hidden="true" />
                )}
              </button>
            </div>

            <h1 className="mt-5 text-2xl font-semibold tracking-tight text-slate-50">
              Ver pantalla remota
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-400">
              Introduce el código de sesión (por ejemplo{' '}
              <span className="font-mono text-slate-200">SOP-482917</span> o solo las 6 cifras). La otra persona deberá aprobar tu solicitud antes de iniciar la vista.
            </p>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="viewer-name-input"
                  className="mb-1.5 block text-xs font-medium text-slate-300"
                >
                  Tu nombre o alias (opcional)
                </label>
                <input
                  id="viewer-name-input"
                  type="text"
                  value={viewerName}
                  onChange={(e) => setViewerName(e.target.value)}
                  disabled={isBusyConnecting}
                  maxLength={40}
                  placeholder="Ej. Carlos — Soporte TI"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-2.5 text-sm text-slate-100 placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none disabled:opacity-60"
                />
              </div>

              <div>
                <label
                  htmlFor="remote-session-id"
                  className="mb-1.5 block text-xs font-medium text-slate-300"
                >
                  ID de sesión
                </label>
                <div className="flex flex-col gap-3 sm:flex-row">
                  <input
                    id="remote-session-id"
                    type="text"
                    value={inputCode}
                    onChange={(e) => {
                      setInputCode(e.target.value);
                      if (error) onClearError();
                    }}
                    onBlur={() => {
                      if (inputCode.trim()) {
                        setInputCode(normalizeSessionId(inputCode));
                      }
                    }}
                    disabled={isBusyConnecting}
                    placeholder="SOP-482917"
                    autoComplete="off"
                    spellCheck={false}
                    className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-4 py-3 font-mono text-lg tracking-wider text-slate-100 uppercase placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none disabled:opacity-60"
                  />
                  {isBusyConnecting ? (
                    <button
                      type="button"
                      onClick={onDisconnect}
                      className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-6 py-3 text-sm font-semibold text-slate-100 transition-colors hover:bg-slate-700 whitespace-nowrap"
                    >
                      Cancelar
                    </button>
                  ) : (
                    <button
                      type="submit"
                      className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-500 px-7 py-3 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-400 whitespace-nowrap"
                    >
                      Conectar
                    </button>
                  )}
                </div>
              </div>
            </form>

            {status === 'connecting' && (
              <div className="mt-5 flex items-center gap-3 rounded-lg border border-cyan-500/30 bg-cyan-950/30 px-4 py-3 text-sm text-cyan-200">
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-cyan-400" aria-hidden="true" />
                <span>
                  Localizando la sesión{' '}
                  <strong className="font-mono font-semibold">{sessionId}</strong> por P2P...
                </span>
              </div>
            )}

            {status === 'awaiting-approval' && (
              <div className="mt-5 flex items-center gap-3 rounded-lg border border-amber-500/40 bg-amber-950/30 px-4 py-3 text-sm text-amber-200">
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-amber-400" aria-hidden="true" />
                <span>
                  {statusNote || 'Esperando a que la otra persona apruebe tu conexión...'}
                </span>
              </div>
            )}

            {statusNote && status === 'disconnected' && (
              <div className="mt-5 rounded-lg border border-slate-700 bg-slate-950/70 px-4 py-3 text-sm text-slate-300">
                {statusNote}
              </div>
            )}

            {lastSessionSummary && (
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950/80 px-4 py-3 text-xs text-slate-300">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <span className="font-semibold text-slate-100">Resumen de sesión</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {formatDuration(lastSessionSummary.durationSec)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {lastSessionSummary.messageCount} mensajes
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {lastSessionSummary.fileCount} archivos
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {messages.length > 0 && (
                    <button
                      type="button"
                      onClick={handleExportSummaryTranscript}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-cyan-300 hover:bg-slate-800 whitespace-nowrap"
                    >
                      <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Exportar chat</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onClearSummary}
                    aria-label="Cerrar resumen"
                    className="rounded p-1 text-slate-500 hover:text-slate-200"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}

            {error && (
              <ErrorBanner error={error} onDismiss={onClearError} className="mt-5" />
            )}
          </div>
        </main>
      ) : (
        /* Active Viewer Remote Video Stage */
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          <div
            ref={stageRef}
            className="relative flex min-h-[60vh] min-w-0 flex-1 flex-col bg-black"
          >
            {/* Top floating info & stats bar */}
            <div className="z-20 flex flex-wrap items-center justify-between gap-2 bg-gradient-to-b from-slate-950/90 via-slate-950/60 to-transparent px-4 py-3">
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-800/90 bg-slate-950/85 px-3 py-1.5 backdrop-blur-md">
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 rounded-full ${statusInfo.dotClass}`}
                />
                <span className={`text-xs font-semibold ${statusInfo.textClass}`}>
                  {statusInfo.label}
                </span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span className="font-mono text-xs text-slate-300 tabular-nums">
                  {sessionId}
                </span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span className="inline-flex items-center gap-1 font-mono text-xs text-slate-300 tabular-nums">
                  <Clock className="h-3 w-3 text-slate-400" aria-hidden="true" />
                  {formatDuration(sessionDurationSec)}
                </span>
                {isRemoteMicEnabled && (
                  <>
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    <span className="text-xs text-cyan-300">Audio remoto activo</span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowStats((prev) => !prev)}
                  aria-label="Mostrar estadísticas reales de red"
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium backdrop-blur-md transition-colors whitespace-nowrap ${
                    showStats
                      ? 'border-cyan-500/50 bg-cyan-500/20 text-cyan-300'
                      : 'border-slate-700 bg-slate-950/85 text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Stats</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsShortcutsOpen(true)}
                  aria-label="Ver atajos de teclado"
                  title="Atajos de teclado"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-950/85 text-slate-200 backdrop-blur-md transition-colors hover:bg-slate-800"
                >
                  <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={onToggleSound}
                  aria-label={soundEnabled ? 'Silenciar alertas sonoras' : 'Activar alertas sonoras'}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-950/85 text-slate-200 backdrop-blur-md transition-colors hover:bg-slate-800"
                >
                  {soundEnabled ? (
                    <Volume2 className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                  ) : (
                    <VolumeX className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                  )}
                </button>

                {!panelOpen && !isFullscreen && (
                  <button
                    type="button"
                    onClick={() => setPanelOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950/85 px-3 py-1.5 text-xs font-medium text-slate-100 backdrop-blur-md transition-colors hover:bg-slate-800 whitespace-nowrap"
                  >
                    <PanelRightOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Panel</span>
                    {totalUnread > 0 && (
                      <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-cyan-500 px-1 font-mono text-[10px] font-semibold text-slate-950 tabular-nums">
                        {totalUnread}
                      </span>
                    )}
                  </button>
                )}
              </div>
            </div>

            {/* Recording indicator strip */}
            {anyRecordingActive && (
              <div
                role="status"
                className="z-20 mx-4 mb-2 flex w-fit items-center gap-2 rounded-lg border border-rose-500/50 bg-rose-950/85 px-3 py-1.5 text-xs font-medium text-rose-100 backdrop-blur-md"
              >
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full bg-rose-500 animate-pulse"
                />
                <span>
                  Grabando sesión localmente
                  {isRecording ? ` · ${formatDuration(recordingSeconds)}` : ' (por la otra persona)'}
                </span>
              </div>
            )}

            {/* Real WebRTC stats floating strip */}
            {showStats && (
              <div className="z-20 mx-4 mb-2 flex w-fit flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-slate-800 bg-slate-950/90 px-3 py-1.5 font-mono text-[11px] text-slate-300 backdrop-blur-md tabular-nums">
                <span>
                  {rtcStats.width && rtcStats.height
                    ? `${rtcStats.width}×${rtcStats.height}`
                    : '—'}
                </span>
                <span>{rtcStats.fps !== null ? `${rtcStats.fps} fps` : '— fps'}</span>
                <span>{formatBitrate(rtcStats.bitrateKbps)}</span>
                <span>{rtcStats.rttMs !== null ? `${rtcStats.rttMs} ms` : '— ms'}</span>
              </div>
            )}

            {error && (
              <div className="z-20 px-4">
                <ErrorBanner error={error} onDismiss={onClearError} />
              </div>
            )}

            {recorderError && (
              <div className="z-20 px-4 pt-1">
                <div
                  role="alert"
                  className="flex items-center justify-between gap-2 rounded-lg border border-rose-500/40 bg-rose-950/80 px-3 py-2 text-xs text-rose-100 backdrop-blur-md"
                >
                  <span>{recorderError}</span>
                  <button
                    type="button"
                    onClick={onClearRecorderError}
                    aria-label="Cerrar error de grabación"
                    className="rounded p-0.5 hover:bg-rose-900/50"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}

            {/* Video viewport + shared transform wrapper for <video> and <AnnotationOverlay> */}
            <div
              ref={viewportRef}
              onPointerDown={handlePanPointerDown}
              onPointerMove={handlePanPointerMove}
              onPointerUp={handlePanPointerUp}
              onPointerCancel={handlePanPointerUp}
              className={`relative flex min-h-0 flex-1 select-none ${
                fitMode === 'original'
                  ? 'overflow-auto items-start justify-start'
                  : 'overflow-hidden items-center justify-center'
              } ${canPan ? (isPanning ? 'cursor-grabbing' : 'cursor-grab') : ''}`}
            >
              {remoteVideoStream ? (
                <>
                  <div
                    className={`relative flex items-center justify-center ${
                      fitMode === 'original' ? '' : 'h-full w-full'
                    }`}
                    style={
                      fitMode === 'contain'
                        ? {
                            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                            transformOrigin: 'center center',
                          }
                        : undefined
                    }
                  >
                    <video
                      ref={videoRef}
                      autoPlay
                      playsInline
                      muted
                      draggable={false}
                      className={
                        fitMode === 'original'
                          ? 'max-w-none'
                          : 'max-h-full max-w-full object-contain'
                      }
                    />
                    <AnnotationOverlay
                      videoRef={videoRef}
                      fitMode={fitMode}
                      tool={isRemoteScreenPaused ? 'none' : annotationTool}
                      color={annotationColor}
                      interactive={!isRemoteScreenPaused}
                      laserPointer={laserPointer}
                      annotations={annotations}
                      onLaserMove={onLaserMove}
                      onStrokeComplete={onStrokeComplete}
                    />
                  </div>

                  {/* Privacy pause curtain */}
                  {isRemoteScreenPaused && (
                    <div
                      role="status"
                      className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-slate-950/92 p-6 text-center backdrop-blur-md"
                    >
                      <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-500/40 bg-amber-500/10 text-amber-400">
                        <EyeOff className="h-7 w-7" aria-hidden="true" />
                      </div>
                      <p className="mt-4 text-lg font-semibold text-slate-50">
                        Pantalla en pausa por privacidad
                      </p>
                      <p className="mt-1.5 max-w-sm text-sm text-slate-400">
                        La persona ocultó temporalmente su pantalla. La vista volverá automáticamente cuando la reanude.
                      </p>
                    </div>
                  )}
                </>
              ) : (
                <div className="max-w-md rounded-xl border border-slate-800 bg-slate-900 p-6 text-center">
                  <Loader2 className="mx-auto h-7 w-7 animate-spin text-emerald-400" aria-hidden="true" />
                  <p className="mt-3 text-sm font-semibold text-slate-100">
                    Esperando vídeo remoto
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    {statusNote || 'Conexión establecida. En cuanto la otra persona comparta pantalla aparecerá aquí.'}
                  </p>
                </div>
              )}
            </div>

            {/* Bottom floating controls toolbar */}
            <div className="z-20 flex flex-col items-center gap-2 bg-gradient-to-t from-slate-950/90 via-slate-950/50 to-transparent px-4 pb-4 pt-5">
              {/* Annotation color & clear row when laser or draw tool is active */}
              {annotationTool !== 'none' && (
                <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/95 px-2.5 py-1.5 backdrop-blur-md">
                  <span className="text-[11px] text-slate-400">
                    {annotationTool === 'laser' ? 'Modo láser' : 'Modo dibujo'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {ANNOTATION_COLORS.map((c) => (
                      <button
                        key={c.value}
                        type="button"
                        onClick={() => setAnnotationColor(c.value)}
                        aria-label={`Color ${c.label}`}
                        className={`h-4 w-4 rounded-full border transition-transform ${
                          annotationColor === c.value
                            ? 'scale-110 border-white'
                            : 'border-slate-700 hover:scale-105'
                        }`}
                        style={{ backgroundColor: c.value }}
                      />
                    ))}
                  </div>
                  {annotations.length > 0 && (
                    <button
                      type="button"
                      onClick={onClearAnnotations}
                      className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] text-slate-300 hover:bg-slate-800 hover:text-white whitespace-nowrap"
                    >
                      <Eraser className="h-3 w-3" aria-hidden="true" />
                      <span>Limpiar</span>
                    </button>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/95 p-1.5 shadow-2xl backdrop-blur-md">
                {/* Annotation tools */}
                <button
                  type="button"
                  onClick={() => setAnnotationTool('none')}
                  aria-label="Modo cursor normal"
                  title="Navegar (Esc)"
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                    annotationTool === 'none'
                      ? 'bg-slate-800 text-slate-50'
                      : 'text-slate-400 hover:bg-slate-800 hover:text-slate-100'
                  }`}
                >
                  <MousePointer2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden xl:inline">Cursor</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAnnotationTool(annotationTool === 'laser' ? 'none' : 'laser')}
                  aria-label="Activar puntero láser"
                  title="Puntero láser (L)"
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                    annotationTool === 'laser'
                      ? 'bg-cyan-500/20 text-cyan-300'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden xl:inline">Láser</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAnnotationTool(annotationTool === 'draw' ? 'none' : 'draw')}
                  aria-label="Dibujar anotaciones temporales"
                  title="Dibujar (D)"
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                    annotationTool === 'draw'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <PenTool className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden xl:inline">Dibujar</span>
                </button>

                <span aria-hidden="true" className="hidden h-5 w-px bg-slate-700 sm:block" />

                {/* Interactive Zoom controls */}
                {fitMode === 'contain' && (
                  <div className="flex items-center gap-0.5 rounded-lg bg-slate-950/70 p-0.5">
                    <button
                      type="button"
                      onClick={() => applyZoom(zoom - 0.25)}
                      disabled={zoom <= MIN_ZOOM || !remoteVideoStream}
                      aria-label="Reducir zoom"
                      title="Alejar"
                      className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-40"
                    >
                      <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={resetZoom}
                      title="Restablecer zoom (R)"
                      aria-label={`Zoom actual ${Math.round(zoom * 100)}%, pulsar para restablecer`}
                      className="min-w-[44px] rounded px-1 py-1 font-mono text-[11px] font-medium text-slate-200 tabular-nums hover:bg-slate-800"
                    >
                      {Math.round(zoom * 100)}%
                    </button>
                    <button
                      type="button"
                      onClick={() => applyZoom(zoom + 0.25)}
                      disabled={zoom >= MAX_ZOOM || !remoteVideoStream}
                      aria-label="Aumentar zoom"
                      title="Acercar"
                      className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-40"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                )}

                {/* Screenshot capture */}
                <button
                  type="button"
                  onClick={handleCaptureSnapshot}
                  disabled={!remoteVideoStream || isRemoteScreenPaused}
                  aria-label="Guardar captura de pantalla PNG"
                  title="Capturar PNG"
                  className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
                >
                  {snapshotSaved ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  ) : (
                    <Camera className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  )}
                </button>

                {/* Local session recording */}
                {isRecorderSupported && remoteVideoStream && (
                  <button
                    type="button"
                    onClick={isRecording ? onStopRecording : onStartRecording}
                    aria-label={isRecording ? 'Detener grabación local' : 'Grabar sesión localmente'}
                    title={isRecording ? 'Detener grabación' : 'Grabar sesión (.webm)'}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                      isRecording
                        ? 'bg-rose-500/20 text-rose-200 hover:bg-rose-500/30'
                        : 'text-slate-200 hover:bg-slate-800'
                    }`}
                  >
                    {isRecording ? (
                      <>
                        <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                        <span className="font-mono text-[11px] tabular-nums">
                          {formatDuration(recordingSeconds)}
                        </span>
                      </>
                    ) : (
                      <Circle className="h-3 w-3 fill-rose-500 text-rose-500" aria-hidden="true" />
                    )}
                  </button>
                )}

                {/* Fit mode */}
                <button
                  type="button"
                  onClick={() => {
                    resetZoom();
                    setFitMode((prev) => (prev === 'contain' ? 'original' : 'contain'));
                  }}
                  aria-label={
                    fitMode === 'contain' ? 'Cambiar a tamaño original' : 'Ajustar a pantalla'
                  }
                  title={fitMode === 'contain' ? 'Tamaño original' : 'Ajustar a pantalla'}
                  className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap"
                >
                  {fitMode === 'contain' ? (
                    <ZoomIn className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  ) : (
                    <Scan className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                  )}
                </button>

                {/* Fullscreen */}
                <button
                  type="button"
                  onClick={handleToggleFullscreen}
                  aria-label={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
                  title={isFullscreen ? 'Salir (F)' : 'Pantalla completa (F)'}
                  className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap"
                >
                  {isFullscreen ? (
                    <Minimize2 className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                  ) : (
                    <Maximize2 className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  )}
                </button>

                {/* Mic */}
                <button
                  type="button"
                  onClick={onToggleMic}
                  aria-label={isMicEnabled ? 'Silenciar micrófono' : 'Activar micrófono'}
                  title={isMicEnabled ? 'Silenciar voz (M)' : 'Activar voz (M)'}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                    isMicEnabled
                      ? 'bg-cyan-500/20 text-cyan-300 hover:bg-cyan-500/30'
                      : 'text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  {isMicEnabled ? (
                    <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <MicOff className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  )}
                </button>

                <span aria-hidden="true" className="hidden h-5 w-px bg-slate-700 sm:block" />

                <button
                  type="button"
                  onClick={onDisconnect}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-rose-500 whitespace-nowrap"
                >
                  <PhoneOff className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Desconectar</span>
                </button>
              </div>
            </div>
          </div>

          {!isFullscreen && (
            <SidePanel
              role="viewer"
              sessionId={sessionId}
              isOpen={panelOpen}
              onClose={() => setPanelOpen(false)}
              activeTab={panelTab}
              onTabChange={setPanelTab}
              messages={messages}
              files={files}
              privateNote={privateNote}
              unreadChatCount={unreadChatCount}
              unreadFilesCount={unreadFilesCount}
              isConnected={isDataChannelOpen}
              onSendMessage={onSendMessage}
              onSendFile={onSendFile}
              onChangePrivateNote={onChangePrivateNote}
            />
          )}
        </div>
      )}

      <ShortcutsModal
        isOpen={isShortcutsOpen}
        role="viewer"
        onClose={() => setIsShortcutsOpen(false)}
      />
    </div>
  );
}
