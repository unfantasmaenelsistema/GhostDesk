import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowLeftRight,
  Check,
  Circle,
  Clock,
  Copy,
  Eraser,
  EyeOff,
  FileDown,
  Keyboard,
  Link2,
  Mic,
  MicOff,
  MonitorUp,
  PanelRightOpen,
  Pause,
  PhoneOff,
  Play,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Square,
  UserCheck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  AnnotationStroke,
  ChatMessage,
  ConnectionStatus,
  LaserPointerState,
  PendingJoinRequest,
  SessionError,
  SessionSummary,
  SharedFileItem,
  SidePanelTab,
  VideoQualityPreset,
  WebRtcStatsSnapshot,
} from '../types/session';
import {
  buildInviteUrl,
  formatChatTranscript,
  formatDuration,
  supportsScreenCapture,
} from '../utils/sessionUtils';
import { QUALITY_PRESETS, formatBitrate } from '../utils/webrtcStats';
import { AnnotationOverlay } from './AnnotationOverlay';
import { ErrorBanner } from './ErrorBanner';
import { QRInviteModal } from './QRInviteModal';
import { ShortcutsModal } from './ShortcutsModal';
import { SidePanel, triggerTextDownload } from './SidePanel';

interface HostViewProps {
  sessionId: string;
  status: ConnectionStatus;
  connectedViewerName: string;
  pendingJoinRequest: PendingJoinRequest | null;
  isScreenSharing: boolean;
  isScreenPaused: boolean;
  isRemoteRecording: boolean;
  isRecording: boolean;
  recordingSeconds: number;
  isRecorderSupported: boolean;
  recorderError: string | null;
  isMicEnabled: boolean;
  isRemoteMicEnabled: boolean;
  isDataChannelOpen: boolean;
  screenStream: MediaStream | null;
  remoteAudioStream: MediaStream | null;
  messages: ChatMessage[];
  files: SharedFileItem[];
  privateNote: string;
  laserPointer: LaserPointerState | null;
  annotations: AnnotationStroke[];
  qualityPreset: VideoQualityPreset;
  rtcStats: WebRtcStatsSnapshot;
  sessionDurationSec: number;
  lastSessionSummary: SessionSummary | null;
  soundEnabled: boolean;
  error: SessionError | null;
  statusNote: string;
  onGoHome: () => void;
  onRegenerateId: () => void;
  onStartShare: (includeMic: boolean) => Promise<void>;
  onSwitchScreenSource: () => Promise<void>;
  onToggleScreenPause: () => void;
  onStartRecording: () => void;
  onStopRecording: () => void;
  onClearRecorderError: () => void;
  onApproveJoin: () => void;
  onRejectJoin: () => void;
  onToggleMic: () => Promise<void>;
  onToggleSound: () => void;
  onChangeQuality: (preset: VideoQualityPreset) => Promise<void>;
  onClearAnnotations: () => void;
  onEndSession: () => void;
  onSendMessage: (text: string) => boolean;
  onSendFile: (file: File) => Promise<boolean>;
  onChangePrivateNote: (note: string) => void;
  onClearError: () => void;
  onClearSummary: () => void;
}

const QUALITY_ORDER: VideoQualityPreset[] = ['saver', 'balanced', 'sharp'];

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const input = document.createElement('input');
    input.value = text;
    input.style.position = 'fixed';
    input.style.opacity = '0';
    document.body.appendChild(input);
    input.select();
    try {
      return document.execCommand('copy');
    } finally {
      document.body.removeChild(input);
    }
  }
}

export function HostView({
  sessionId,
  status,
  connectedViewerName,
  pendingJoinRequest,
  isScreenSharing,
  isScreenPaused,
  isRemoteRecording,
  isRecording,
  recordingSeconds,
  isRecorderSupported,
  recorderError,
  isMicEnabled,
  isRemoteMicEnabled,
  isDataChannelOpen,
  screenStream,
  remoteAudioStream,
  messages,
  files,
  privateNote,
  laserPointer,
  annotations,
  qualityPreset,
  rtcStats,
  sessionDurationSec,
  lastSessionSummary,
  soundEnabled,
  error,
  statusNote,
  onGoHome,
  onRegenerateId,
  onStartShare,
  onSwitchScreenSource,
  onToggleScreenPause,
  onStartRecording,
  onStopRecording,
  onClearRecorderError,
  onApproveJoin,
  onRejectJoin,
  onToggleMic,
  onToggleSound,
  onChangeQuality,
  onClearAnnotations,
  onEndSession,
  onSendMessage,
  onSendFile,
  onChangePrivateNote,
  onClearError,
  onClearSummary,
}: HostViewProps) {
  const [includeMicOnStart, setIncludeMicOnStart] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [isSwitching, setIsSwitching] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);
  const [panelTab, setPanelTab] = useState<SidePanelTab>('chat');
  const [showStats, setShowStats] = useState(false);
  const [isQRModalOpen, setIsQRModalOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [seenMessages, setSeenMessages] = useState(0);
  const [seenFiles, setSeenFiles] = useState(0);

  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);

  const canCapture = supportsScreenCapture();
  const isTechnicianConnected = status === 'connected' && isDataChannelOpen;
  const showActiveWorkspace = isScreenSharing || isTechnicianConnected;
  const inviteUrl = sessionId
    ? buildInviteUrl(window.location.origin, window.location.pathname, sessionId)
    : '';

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

  useEffect(() => {
    if (!showActiveWorkspace) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === 'Escape') {
        setIsQRModalOpen(false);
        setIsShortcutsOpen(false);
        return;
      }
      if (isTypingTarget(event.target)) return;
      const key = event.key.toLowerCase();
      if (key === 'm') {
        event.preventDefault();
        void onToggleMic();
      } else if (key === 'p' && screenStream) {
        event.preventDefault();
        onToggleScreenPause();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showActiveWorkspace, screenStream, onToggleMic, onToggleScreenPause]);

  const unreadChatCount =
    panelOpen && panelTab === 'chat' ? 0 : Math.max(0, messages.length - seenMessages);
  const unreadFilesCount =
    panelOpen && panelTab === 'files' ? 0 : Math.max(0, files.length - seenFiles);
  const totalUnread = unreadChatCount + unreadFilesCount;

  useEffect(() => {
    if (previewVideoRef.current) {
      previewVideoRef.current.srcObject = screenStream;
    }
  }, [screenStream]);

  useEffect(() => {
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = remoteAudioStream;
    }
  }, [remoteAudioStream]);

  const handleCopySessionId = async () => {
    if (!sessionId) return;
    if (await copyTextSafe(sessionId)) {
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1800);
    }
  };

  const handleCopyInviteLink = async () => {
    if (!inviteUrl) return;
    if (await copyTextSafe(inviteUrl)) {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  const handleStartClick = async () => {
    setIsStarting(true);
    try {
      await onStartShare(includeMicOnStart);
    } finally {
      setIsStarting(false);
    }
  };

  const handleSwitchClick = async () => {
    setIsSwitching(true);
    try {
      await onSwitchScreenSource();
    } finally {
      setIsSwitching(false);
    }
  };

  const handleExportSummaryTranscript = () => {
    const content = formatChatTranscript(sessionId, messages, 'host');
    const safeId = (sessionId || 'sesion').toLowerCase().replace(/[^a-z0-9-]/g, '');
    triggerTextDownload(`ghostdesk-chat-${safeId}.txt`, content);
  };

  const approvalCard = pendingJoinRequest ? (
    <div
      role="alertdialog"
      aria-labelledby="join-request-title"
      className="rounded-xl border border-cyan-500/60 bg-cyan-950/50 p-4 shadow-xl"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-cyan-400" aria-hidden="true" />
          <div>
            <p id="join-request-title" className="text-sm font-semibold text-slate-50">
              {pendingJoinRequest.viewerName} quiere conectarse a tu sesión
            </p>
            <p className="mt-0.5 text-xs text-cyan-100/80">
              Solo podrá ver tu pantalla y usar el chat/archivos si aceptas el acceso.
            </p>
            <p className="mt-1.5 text-xs font-medium text-amber-200">
              El nombre lo escribe quien se conecta. Acepta solo si estás hablando con alguien que conoces: ni tu banco ni ninguna empresa te llamará para ver tu pantalla.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onRejectJoin}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Rechazar</span>
          </button>
          <button
            type="button"
            onClick={onApproveJoin}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400 whitespace-nowrap"
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Aceptar</span>
          </button>
        </div>
      </div>
    </div>
  ) : null;

  const hasStatsData = rtcStats.width !== null || rtcStats.rttMs !== null;
  const anyRecordingActive = isRecording || isRemoteRecording;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {!showActiveWorkspace ? (
        /* Setup / Ready to share screen */
        <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-6 py-10">
          <button
            type="button"
            onClick={onGoHome}
            className="mb-6 inline-flex w-fit items-center gap-1.5 text-sm text-slate-400 transition-colors hover:text-slate-100"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Volver al inicio</span>
          </button>

          {approvalCard && <div className="mb-5">{approvalCard}</div>}

          <div className="rounded-xl border border-slate-800 bg-slate-900 p-6 sm:p-8">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 flex-1">
                <h1 className="text-2xl font-semibold tracking-tight text-slate-50">
                  Compartir mi pantalla
                </h1>
                <p className="mt-2 text-sm leading-relaxed text-slate-400">
                  Dicta este código, envía el enlace directo o muestra el QR. Tendrás que aprobar manualmente la entrada del técnico antes de compartir nada.
                </p>
              </div>
              <button
                type="button"
                onClick={onToggleSound}
                aria-label={soundEnabled ? 'Silenciar alertas sonoras' : 'Activar alertas sonoras'}
                title={soundEnabled ? 'Alertas sonoras activas' : 'Alertas sonoras silenciadas'}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-800 bg-slate-950 text-slate-300 transition-colors hover:border-slate-700 hover:text-white"
              >
                {soundEnabled ? (
                  <Volume2 className="h-4 w-4 text-cyan-400" aria-hidden="true" />
                ) : (
                  <VolumeX className="h-4 w-4 text-slate-500" aria-hidden="true" />
                )}
              </button>
            </div>

            {/* Session ID Box */}
            <div className="mt-6 flex flex-col gap-4 rounded-lg border border-slate-800 bg-slate-950 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs font-medium text-slate-400">Tu código de sesión</p>
                <p
                  data-testid="host-session-id"
                  className="mt-1 font-mono text-3xl font-semibold tracking-wider text-cyan-400 tabular-nums sm:text-4xl"
                >
                  {sessionId || 'SOP-····'}
                </p>
                <p className="mt-1.5 text-xs text-slate-500">
                  {status === 'initializing'
                    ? 'Preparando canal de señalización...'
                    : status === 'error'
                      ? 'Error al registrar el código'
                      : 'Listo para recibir al técnico'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopySessionId}
                  disabled={!sessionId}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3.5 py-2.5 text-xs font-medium text-slate-100 transition-colors hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
                >
                  {copiedId ? (
                    <>
                      <Check className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                      <span>ID copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" aria-hidden="true" />
                      <span>Copiar ID</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleCopyInviteLink}
                  disabled={!sessionId}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3.5 py-2.5 text-xs font-medium text-cyan-300 transition-colors hover:bg-cyan-500/20 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
                >
                  {copiedLink ? (
                    <>
                      <Check className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                      <span>Enlace copiado</span>
                    </>
                  ) : (
                    <>
                      <Link2 className="h-4 w-4" aria-hidden="true" />
                      <span>Copiar enlace</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setIsQRModalOpen(true)}
                  disabled={!sessionId}
                  aria-label="Mostrar código QR de invitación"
                  title="Mostrar código QR"
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 text-xs font-medium text-slate-200 transition-colors hover:border-cyan-500/50 hover:text-cyan-300 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
                >
                  <QrCode className="h-4 w-4" aria-hidden="true" />
                  <span>QR</span>
                </button>
                <button
                  type="button"
                  onClick={onRegenerateId}
                  aria-label="Generar otro código de sesión"
                  title="Generar otro código"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-slate-400 transition-colors hover:border-slate-700 hover:text-slate-100"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {!canCapture && (
              <div
                role="alert"
                className="mt-5 flex items-start gap-3 rounded-lg border border-amber-500/40 bg-amber-950/40 px-4 py-3 text-amber-100"
              >
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" aria-hidden="true" />
                <div className="text-sm">
                  <p className="font-semibold">Captura de pantalla no disponible en este navegador</p>
                  <p className="mt-0.5 text-amber-200/90">
                    La mayoría de navegadores móviles no permiten compartir pantalla. Abre GhostDesk desde un ordenador con Chrome, Edge o Firefox.
                  </p>
                </div>
              </div>
            )}

            {statusNote && (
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

            {/* Video quality selector */}
            <div className="mt-6 flex flex-col gap-3 border-t border-slate-800 pt-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-medium text-slate-200">Calidad de transmisión</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {QUALITY_PRESETS[qualityPreset].description}
                </p>
              </div>
              <div
                role="group"
                aria-label="Selector de calidad de vídeo"
                className="flex items-center gap-1 rounded-lg bg-slate-950 p-1"
              >
                {QUALITY_ORDER.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onChangeQuality(preset)}
                    className={`flex-1 rounded-md px-3 py-1.5 text-center text-xs font-medium transition-colors whitespace-nowrap sm:flex-none ${
                      qualityPreset === preset
                        ? 'bg-slate-800 text-cyan-300'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {QUALITY_PRESETS[preset].shortLabel}
                  </button>
                ))}
              </div>
            </div>

            {/* Optional Microphone toggle before sharing */}
            <div className="mt-5 flex items-center justify-between gap-4 border-t border-slate-800 pt-5">
              <div>
                <p
                  id="include-mic-label"
                  className="flex items-center gap-2 text-sm font-medium text-slate-200"
                >
                  {includeMicOnStart ? (
                    <Mic className="h-4 w-4 text-cyan-400" aria-hidden="true" />
                  ) : (
                    <MicOff className="h-4 w-4 text-slate-500" aria-hidden="true" />
                  )}
                  <span>Activar micrófono al compartir</span>
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Opcional. Permite hablar con el técnico durante la sesión (puedes silenciarlo en cualquier momento).
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={includeMicOnStart}
                aria-labelledby="include-mic-label"
                onClick={() => setIncludeMicOnStart((prev) => !prev)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 ${
                  includeMicOnStart
                    ? 'border-cyan-500 bg-cyan-500'
                    : 'border-slate-700 bg-slate-800'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`inline-block h-4 w-4 transform rounded-full bg-slate-50 shadow transition-transform ${
                    includeMicOnStart ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
              <button
                type="button"
                onClick={handleStartClick}
                disabled={isStarting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-500 px-6 py-3 text-sm font-semibold text-slate-950 transition-colors hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto whitespace-nowrap"
              >
                <MonitorUp className="h-4 w-4" aria-hidden="true" />
                <span>
                  {isStarting
                    ? 'Solicitando permiso...'
                    : 'Iniciar compartición de pantalla'}
                </span>
              </button>
            </div>
          </div>
        </main>
      ) : (
        /* Active Host Sharing / Connected View */
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          <div className="flex min-w-0 flex-1 flex-col">
            {/* Prominent Status Banner */}
            <div
              className={`flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3.5 ${
                isTechnicianConnected
                  ? 'border-emerald-500/40 bg-emerald-950/50'
                  : 'border-slate-800 bg-slate-900/70'
              }`}
            >
              <div className="flex min-w-0 items-center gap-3">
                <span
                  aria-hidden="true"
                  className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                    isTechnicianConnected ? 'bg-emerald-400' : 'bg-cyan-400'
                  }`}
                />
                <div className="min-w-0">
                  <p
                    className={`text-sm font-semibold ${
                      isTechnicianConnected ? 'text-emerald-200' : 'text-slate-100'
                    }`}
                  >
                    {isTechnicianConnected
                      ? `${connectedViewerName || 'Técnico'} conectado viendo tu pantalla`
                      : 'Esperando a que el técnico se conecte'}
                  </p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-400">
                    <span>Código:</span>
                    <span className="font-mono font-medium text-slate-200 tabular-nums">
                      {sessionId}
                    </span>
                    {isTechnicianConnected && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums text-emerald-300">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          {formatDuration(sessionDurationSec)}
                        </span>
                      </>
                    )}
                    {isRemoteMicEnabled && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 text-emerald-300">
                          <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          Técnico con voz activa
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isTechnicianConnected && (
                  <button
                    type="button"
                    onClick={() => setShowStats((prev) => !prev)}
                    aria-label="Mostrar estadísticas reales de conexión"
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                      showStats
                        ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-300'
                        : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Estadísticas</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setIsShortcutsOpen(true)}
                  aria-label="Ver atajos de teclado"
                  title="Atajos de teclado"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
                >
                  <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={onToggleSound}
                  aria-label={soundEnabled ? 'Silenciar alertas sonoras' : 'Activar alertas sonoras'}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-300 transition-colors hover:bg-slate-800"
                >
                  {soundEnabled ? (
                    <Volume2 className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                  ) : (
                    <VolumeX className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleCopyInviteLink}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap"
                >
                  {copiedLink ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                      <span>Copiado</span>
                    </>
                  ) : (
                    <>
                      <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Copiar enlace</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setIsQRModalOpen(true)}
                  aria-label="Mostrar código QR"
                  title="Mostrar QR"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-200 transition-colors hover:bg-slate-800 hover:text-cyan-300"
                >
                  <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                </button>

                {!panelOpen && (
                  <button
                    type="button"
                    onClick={() => setPanelOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap"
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

            {/* Active recording notification strip */}
            {anyRecordingActive && (
              <div
                role="status"
                className="flex items-center justify-between gap-2 border-b border-rose-500/40 bg-rose-950/60 px-5 py-2 text-xs font-medium text-rose-100"
              >
                <span className="inline-flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 rounded-full bg-rose-500 animate-pulse"
                  />
                  <span>
                    Grabando sesión localmente
                    {isRecording ? ` · ${formatDuration(recordingSeconds)}` : ' (por el técnico)'}
                  </span>
                </span>
                {isRecording && (
                  <button
                    type="button"
                    onClick={onStopRecording}
                    className="rounded border border-rose-400/50 bg-rose-900/60 px-2 py-0.5 text-[11px] font-semibold text-rose-50 hover:bg-rose-800 whitespace-nowrap"
                  >
                    Detener y guardar
                  </button>
                )}
              </div>
            )}

            {/* Real WebRTC stats strip */}
            {showStats && isTechnicianConnected && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-slate-800 bg-slate-950 px-5 py-2 font-mono text-xs text-slate-300 tabular-nums">
                <span>
                  Resolución:{' '}
                  <strong className="text-slate-100">
                    {rtcStats.width && rtcStats.height
                      ? `${rtcStats.width}×${rtcStats.height}`
                      : '—'}
                  </strong>
                </span>
                <span>
                  FPS: <strong className="text-slate-100">{rtcStats.fps ?? '—'}</strong>
                </span>
                <span>
                  Bitrate:{' '}
                  <strong className="text-slate-100">
                    {formatBitrate(rtcStats.bitrateKbps)}
                  </strong>
                </span>
                <span>
                  Latencia RTT:{' '}
                  <strong className="text-slate-100">
                    {hasStatsData && rtcStats.rttMs !== null ? `${rtcStats.rttMs} ms` : '—'}
                  </strong>
                </span>
              </div>
            )}

            {approvalCard && <div className="px-5 pt-4">{approvalCard}</div>}

            {error && (
              <div className="px-5 pt-4">
                <ErrorBanner error={error} onDismiss={onClearError} />
              </div>
            )}

            {recorderError && (
              <div className="px-5 pt-3">
                <div
                  role="alert"
                  className="flex items-center justify-between gap-2 rounded-lg border border-rose-500/40 bg-rose-950/50 px-3 py-2 text-xs text-rose-200"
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

            {/* Local Screen Preview with live remote annotations overlay */}
            <div className="flex min-h-0 flex-1 flex-col items-center justify-center bg-slate-950 p-4 sm:p-6">
              {screenStream ? (
                <div className="relative flex w-full max-w-5xl flex-1 items-center justify-center overflow-hidden rounded-xl border border-slate-800 bg-black">
                  <video
                    ref={previewVideoRef}
                    autoPlay
                    muted
                    playsInline
                    className={`max-h-[62vh] w-full object-contain transition-opacity ${
                      isScreenPaused ? 'opacity-20' : 'opacity-100'
                    }`}
                  />
                  <AnnotationOverlay
                    videoRef={previewVideoRef}
                    fitMode="contain"
                    tool="none"
                    color="#22d3ee"
                    interactive={false}
                    laserPointer={laserPointer}
                    annotations={annotations}
                  />

                  {isScreenPaused && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/75 p-6 text-center backdrop-blur-sm">
                      <EyeOff className="h-10 w-10 text-amber-400" aria-hidden="true" />
                      <p className="mt-3 text-base font-semibold text-slate-50">
                        Pantalla en pausa por privacidad
                      </p>
                      <p className="mt-1 max-w-sm text-xs text-slate-300">
                        El técnico ve un aviso temporal y no puede visualizar tu pantalla hasta que reanudes.
                      </p>
                      <button
                        type="button"
                        onClick={onToggleScreenPause}
                        className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-amber-400 whitespace-nowrap"
                      >
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Reanudar pantalla</span>
                      </button>
                    </div>
                  )}

                  <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded-md bg-slate-950/85 px-2.5 py-1 text-xs font-medium text-slate-200">
                    <span>
                      {isScreenPaused
                        ? 'Compartición pausada'
                        : 'Vista previa de lo que compartes'}
                    </span>
                    {annotations.length > 0 && (
                      <button
                        type="button"
                        onClick={onClearAnnotations}
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-cyan-300 hover:bg-slate-800"
                      >
                        <Eraser className="h-3 w-3" aria-hidden="true" />
                        <span>Limpiar marcas</span>
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="max-w-md rounded-xl border border-slate-800 bg-slate-900 p-6 text-center">
                  <MonitorUp className="mx-auto h-8 w-8 text-cyan-400" aria-hidden="true" />
                  <p className="mt-3 text-sm font-semibold text-slate-100">
                    Aún no estás compartiendo pantalla
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    El técnico ya está conectado. Pulsa el botón para elegir qué ventana o pantalla mostrar.
                  </p>
                  <button
                    type="button"
                    onClick={handleStartClick}
                    className="mt-4 inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-cyan-400 whitespace-nowrap"
                  >
                    <MonitorUp className="h-4 w-4" aria-hidden="true" />
                    <span>Compartir pantalla ahora</span>
                  </button>
                </div>
              )}
            </div>

            {/* Action bar */}
            <div className="flex flex-wrap items-center justify-center gap-2.5 border-t border-slate-800 bg-slate-900 px-4 py-3 sm:justify-between sm:px-5">
              <div className="flex flex-wrap items-center justify-center gap-2">
                {screenStream && (
                  <>
                    <button
                      type="button"
                      onClick={onToggleScreenPause}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                        isScreenPaused
                          ? 'border-amber-500/60 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                          : 'border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800'
                      }`}
                    >
                      {isScreenPaused ? (
                        <>
                          <Play className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Reanudar</span>
                        </>
                      ) : (
                        <>
                          <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Pausar pantalla</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={handleSwitchClick}
                      disabled={isSwitching}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
                    >
                      <ArrowLeftRight className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                      <span>{isSwitching ? 'Cambiando...' : 'Cambiar pantalla'}</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={onToggleMic}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                    isMicEnabled
                      ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-300 hover:bg-cyan-500/25'
                      : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  {isMicEnabled ? (
                    <>
                      <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Silenciar</span>
                    </>
                  ) : (
                    <>
                      <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Micrófono</span>
                    </>
                  )}
                </button>

                {isRecorderSupported && screenStream && (
                  <button
                    type="button"
                    onClick={isRecording ? onStopRecording : onStartRecording}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                      isRecording
                        ? 'border-rose-500/60 bg-rose-500/20 text-rose-200 hover:bg-rose-500/30'
                        : 'border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800'
                    }`}
                  >
                    {isRecording ? (
                      <>
                        <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                        <span className="font-mono tabular-nums">
                          Detener ({formatDuration(recordingSeconds)})
                        </span>
                      </>
                    ) : (
                      <>
                        <Circle className="h-3 w-3 fill-rose-500 text-rose-500" aria-hidden="true" />
                        <span>Grabar</span>
                      </>
                    )}
                  </button>
                )}

                <div
                  role="group"
                  aria-label="Calidad de vídeo"
                  className="hidden items-center gap-1 rounded-lg bg-slate-950 p-1 xl:flex"
                >
                  {QUALITY_ORDER.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => onChangeQuality(preset)}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                        qualityPreset === preset
                          ? 'bg-slate-800 text-cyan-300'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {QUALITY_PRESETS[preset].shortLabel}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={onEndSession}
                className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-rose-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-400 whitespace-nowrap sm:text-sm"
              >
                <PhoneOff className="h-4 w-4" aria-hidden="true" />
                <span>Finalizar sesión</span>
              </button>
            </div>
          </div>

          <SidePanel
            role="host"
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
            isConnected={isTechnicianConnected}
            onSendMessage={onSendMessage}
            onSendFile={onSendFile}
            onChangePrivateNote={onChangePrivateNote}
          />
        </div>
      )}

      <QRInviteModal
        isOpen={isQRModalOpen}
        sessionId={sessionId}
        inviteUrl={inviteUrl}
        onClose={() => setIsQRModalOpen(false)}
      />
      <ShortcutsModal
        isOpen={isShortcutsOpen}
        role="host"
        onClose={() => setIsShortcutsOpen(false)}
      />
    </div>
  );
}
