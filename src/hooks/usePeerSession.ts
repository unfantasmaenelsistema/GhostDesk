import { useCallback, useEffect, useRef, useState } from 'react';
import Peer, { type DataConnection, type MediaConnection } from 'peerjs';
import type {
  AnnotationColor,
  AnnotationStroke,
  AppMode,
  ChatMessage,
  ConnectionStatus,
  CustomTurnConfig,
  DataMessage,
  LaserPointerState,
  PendingJoinRequest,
  SessionError,
  SessionSummary,
  SharedFileItem,
  VideoQualityPreset,
  WebRtcStatsSnapshot,
} from '../types/session';
import { buildIceServers } from '../utils/networkConfig';
import { parseDataMessage } from '../utils/protocol';
import {
  CONNECTION_TIMEOUT_MS,
  FILE_CHUNK_SIZE_BYTES,
  appendChatMessage,
  calculateTransferProgress,
  createMessageId,
  generateSessionId,
  isValidSessionId,
  mapMediaErrorToSpanish,
  mapPeerErrorToSpanish,
  normalizeSessionId,
  supportsScreenCapture,
  toPeerBrokerId,
  validateFileSize,
} from '../utils/sessionUtils';
import {
  LASER_TTL_MS,
  MAX_ACTIVE_STROKES,
  pruneExpiredStrokes,
} from '../utils/annotations';
import {
  EMPTY_STATS,
  QUALITY_PRESETS,
  type PreviousByteSample,
  parseRtcStats,
} from '../utils/webrtcStats';
import {
  loadSoundEnabled,
  playSoundCue,
  saveSoundEnabled,
} from '../utils/sound';

interface IncomingFileBuffer {
  id: string;
  name: string;
  size: number;
  totalChunks: number;
  receivedChunks: number;
  receivedBytes: number;
  chunks: ArrayBuffer[];
  timestamp: number;
}

const APPROVAL_TIMEOUT_MS = 60000;
const JOIN_REQUEST_TIMEOUT_MS = 10000;
const RECONNECT_MIN_MS = 1000;
const RECONNECT_MAX_MS = 15000;

export interface UsePeerSessionResult {
  mode: AppMode;
  status: ConnectionStatus;
  sessionId: string;
  connectedPeerId: string;
  connectedViewerName: string;
  pendingJoinRequest: PendingJoinRequest | null;
  isScreenSharing: boolean;
  isScreenPaused: boolean;
  isRemoteScreenPaused: boolean;
  isRemoteRecording: boolean;
  isMicEnabled: boolean;
  isRemoteMicEnabled: boolean;
  isDataChannelOpen: boolean;
  screenStream: MediaStream | null;
  remoteVideoStream: MediaStream | null;
  remoteAudioStream: MediaStream | null;
  messages: ChatMessage[];
  files: SharedFileItem[];
  laserPointer: LaserPointerState | null;
  annotations: AnnotationStroke[];
  qualityPreset: VideoQualityPreset;
  rtcStats: WebRtcStatsSnapshot;
  sessionDurationSec: number;
  lastSessionSummary: SessionSummary | null;
  soundEnabled: boolean;
  error: SessionError | null;
  statusNote: string;
  enterHostMode: () => void;
  enterViewerMode: (prefillSessionId?: string) => void;
  goHome: () => void;
  regenerateSessionId: () => void;
  startScreenShare: (includeMic: boolean) => Promise<void>;
  switchScreenSource: () => Promise<void>;
  toggleScreenPause: () => void;
  notifyRecordingState: (active: boolean) => void;
  connectToHost: (rawId: string, viewerName?: string) => void;
  approveJoinRequest: () => void;
  rejectJoinRequest: () => void;
  toggleMic: () => Promise<void>;
  toggleSound: () => void;
  setQualityPreset: (preset: VideoQualityPreset) => Promise<void>;
  sendChatMessage: (text: string) => boolean;
  sendFile: (file: File) => Promise<boolean>;
  sendLaserMove: (x: number, y: number, color: AnnotationColor, pulse?: boolean) => void;
  sendAnnotationStroke: (stroke: AnnotationStroke) => void;
  clearAnnotations: () => void;
  endSession: (options?: { stayInMode?: boolean; note?: string }) => void;
  clearError: () => void;
  clearSummary: () => void;
}

function stopStreamTracks(stream: MediaStream | null) {
  if (!stream) return;
  stream.getTracks().forEach((track) => {
    try {
      track.stop();
    } catch {
      // Ignore stop errors
    }
  });
}

async function waitForDataChannelDrain(conn: DataConnection): Promise<void> {
  const dc = (conn as unknown as { dataChannel?: RTCDataChannel }).dataChannel;
  if (!dc) return;
  const maxBuffered = 512 * 1024;
  let loops = 0;
  while (dc.readyState === 'open' && dc.bufferedAmount > maxBuffered && loops < 200) {
    await new Promise((resolve) => setTimeout(resolve, 25));
    loops += 1;
  }
}

function reconnectPeer(peer: Peer) {
  if (peer.destroyed || !peer.disconnected) return;
  try {
    peer.reconnect();
  } catch {
    // Se volverá a intentar en el siguiente aviso de desconexión
  }
}

async function applyVideoQualityToCall(
  call: MediaConnection | null,
  preset: VideoQualityPreset
): Promise<void> {
  if (!call) return;
  const pc = call.peerConnection;
  if (!pc || typeof pc.getSenders !== 'function') return;
  const config = QUALITY_PRESETS[preset];

  const videoSender = pc.getSenders().find((s) => s.track && s.track.kind === 'video');
  if (!videoSender || typeof videoSender.getParameters !== 'function') return;

  try {
    const params = videoSender.getParameters();
    if (!params.encodings || params.encodings.length === 0) {
      params.encodings = [{}];
    }
    params.encodings[0].maxBitrate = config.maxBitrate;
    params.encodings[0].maxFramerate = config.maxFramerate;
    params.degradationPreference = config.degradationPreference;
    await videoSender.setParameters(params);
  } catch {
    // Some browsers restrict specific encoding parameters on screen tracks
  }
}

export function usePeerSession(turnConfig: CustomTurnConfig): UsePeerSessionResult {
  const [mode, setMode] = useState<AppMode>('home');
  const [status, setStatus] = useState<ConnectionStatus>('idle');
  const [sessionId, setSessionId] = useState<string>('');
  const [connectedPeerId, setConnectedPeerId] = useState<string>('');
  const [connectedViewerName, setConnectedViewerName] = useState<string>('');
  const [pendingJoinRequest, setPendingJoinRequest] = useState<PendingJoinRequest | null>(null);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [isScreenPaused, setIsScreenPaused] = useState(false);
  const [isRemoteScreenPaused, setIsRemoteScreenPaused] = useState(false);
  const [isRemoteRecording, setIsRemoteRecording] = useState(false);
  const [isMicEnabled, setIsMicEnabled] = useState(false);
  const [isRemoteMicEnabled, setIsRemoteMicEnabled] = useState(false);
  const [isDataChannelOpen, setIsDataChannelOpen] = useState(false);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [remoteVideoStream, setRemoteVideoStream] = useState<MediaStream | null>(null);
  const [remoteAudioStream, setRemoteAudioStream] = useState<MediaStream | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [files, setFiles] = useState<SharedFileItem[]>([]);
  const [laserPointer, setLaserPointer] = useState<LaserPointerState | null>(null);
  const [annotations, setAnnotations] = useState<AnnotationStroke[]>([]);
  const [qualityPreset, setQualityPresetState] = useState<VideoQualityPreset>('balanced');
  const [rtcStats, setRtcStats] = useState<WebRtcStatsSnapshot>(EMPTY_STATS);
  const [sessionDurationSec, setSessionDurationSec] = useState<number>(0);
  const [lastSessionSummary, setLastSessionSummary] = useState<SessionSummary | null>(null);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => loadSoundEnabled());
  const [error, setError] = useState<SessionError | null>(null);
  const [statusNote, setStatusNote] = useState<string>('');

  const modeRef = useRef<AppMode>('home');
  const statusRef = useRef<ConnectionStatus>('idle');
  const sessionIdRef = useRef<string>('');
  const turnConfigRef = useRef<CustomTurnConfig>(turnConfig);
  const prevTurnKeyRef = useRef<string>(JSON.stringify(turnConfig));
  const soundEnabledRef = useRef<boolean>(soundEnabled);
  const qualityPresetRef = useRef<VideoQualityPreset>('balanced');
  const pendingJoinRef = useRef<PendingJoinRequest | null>(null);
  const approvedRef = useRef<boolean>(false);
  const viewerNameRef = useRef<string>('');
  const sessionDurationRef = useRef<number>(0);
  const messagesCountRef = useRef<number>(0);
  const filesCountRef = useRef<number>(0);
  const baseMessagesRef = useRef<number>(0);
  const baseFilesRef = useRef<number>(0);
  const isScreenPausedRef = useRef<boolean>(false);

  const peerRef = useRef<Peer | null>(null);
  const dataConnRef = useRef<DataConnection | null>(null);
  const screenCallRef = useRef<MediaConnection | null>(null);
  const audioOutCallRef = useRef<MediaConnection | null>(null);
  const audioInCallRef = useRef<MediaConnection | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const localMicStreamRef = useRef<MediaStream | null>(null);
  const remoteVideoStreamRef = useRef<MediaStream | null>(null);
  const remoteAudioStreamRef = useRef<MediaStream | null>(null);
  const connectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const incomingFilesRef = useRef<Map<string, IncomingFileBuffer>>(new Map());
  const blobUrlsRef = useRef<string[]>([]);
  const hostRetryCountRef = useRef<number>(0);
  const prevByteSampleRef = useRef<PreviousByteSample | null>(null);
  const initHostPeerRef = useRef<((desiredDisplayId?: string) => void) | null>(null);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);
  useEffect(() => {
    statusRef.current = status;
  }, [status]);
  useEffect(() => {
    sessionIdRef.current = sessionId;
  }, [sessionId]);
  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);
  useEffect(() => {
    qualityPresetRef.current = qualityPreset;
  }, [qualityPreset]);
  useEffect(() => {
    isScreenPausedRef.current = isScreenPaused;
  }, [isScreenPaused]);
  useEffect(() => {
    pendingJoinRef.current = pendingJoinRequest;
  }, [pendingJoinRequest]);
  useEffect(() => {
    sessionDurationRef.current = sessionDurationSec;
  }, [sessionDurationSec]);
  useEffect(() => {
    messagesCountRef.current = messages.length;
  }, [messages.length]);
  useEffect(() => {
    filesCountRef.current = files.length;
  }, [files.length]);

  useEffect(() => {
    const nextKey = JSON.stringify(turnConfig);
    turnConfigRef.current = turnConfig;
    if (prevTurnKeyRef.current !== nextKey) {
      prevTurnKeyRef.current = nextKey;
      if (
        modeRef.current === 'host' &&
        !dataConnRef.current?.open &&
        !screenStreamRef.current &&
        sessionIdRef.current
      ) {
        initHostPeerRef.current?.(sessionIdRef.current);
      }
    }
  }, [turnConfig]);

  // Real session duration elapsed timer while connected
  useEffect(() => {
    if (status !== 'connected') return;
    const startedAt = Date.now() - sessionDurationRef.current * 1000;
    const timer = window.setInterval(() => {
      setSessionDurationSec(Math.max(0, Math.floor((Date.now() - startedAt) / 1000)));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [status]);

  // Real WebRTC getStats() polling every 2s while connected
  useEffect(() => {
    if (status !== 'connected') {
      prevByteSampleRef.current = null;
      setRtcStats(EMPTY_STATS);
      return;
    }

    const direction = mode === 'host' ? 'outbound' : 'inbound';
    const interval = window.setInterval(async () => {
      const pc = screenCallRef.current?.peerConnection;
      if (!pc || typeof pc.getStats !== 'function') return;
      try {
        const report = await pc.getStats();
        const entries: unknown[] = [];
        report.forEach((value) => {
          entries.push(value);
        });
        const { stats, nextSample } = parseRtcStats(
          entries as Array<Record<string, unknown>>,
          direction,
          prevByteSampleRef.current
        );
        prevByteSampleRef.current = nextSample;
        setRtcStats(stats);
      } catch {
        // Ignore transient getStats failures during renegotiation/close
      }
    }, 2000);

    return () => window.clearInterval(interval);
  }, [status, mode]);

  // Periodically prune expired laser/annotations so memory & renders stay clean
  useEffect(() => {
    if (!laserPointer && annotations.length === 0) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setAnnotations((prev) => {
        const pruned = pruneExpiredStrokes(prev, now);
        return pruned.length === prev.length ? prev : pruned;
      });
      setLaserPointer((prev) => (prev && prev.expiresAt <= now ? null : prev));
    }, 450);
    return () => window.clearInterval(timer);
  }, [laserPointer, annotations.length]);

  const clearConnectTimeout = useCallback(() => {
    if (connectTimeoutRef.current) {
      clearTimeout(connectTimeoutRef.current);
      connectTimeoutRef.current = null;
    }
  }, []);

  const revokeAllBlobUrls = useCallback(() => {
    blobUrlsRef.current.forEach((url) => {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore revoke errors
      }
    });
    blobUrlsRef.current = [];
  }, []);

  const recordSummaryIfConnected = useCallback(() => {
    // El chat se conserva entre técnicos sucesivos: cada resumen cuenta solo lo suyo
    const messageCount = messagesCountRef.current - baseMessagesRef.current;
    const fileCount = filesCountRef.current - baseFilesRef.current;
    if (sessionDurationRef.current > 0 || messageCount > 0 || fileCount > 0) {
      setLastSessionSummary({
        sessionId: sessionIdRef.current,
        peerName: modeRef.current === 'host' ? viewerNameRef.current : '',
        durationSec: sessionDurationRef.current,
        messageCount,
        fileCount,
      });
    }
  }, []);

  const sendDataMessage = useCallback((msg: DataMessage): boolean => {
    const conn = dataConnRef.current;
    if (!conn || !conn.open) return false;
    try {
      conn.send(msg);
      return true;
    } catch {
      return false;
    }
  }, []);

  const initiateHostMediaCalls = useCallback((targetPeerId: string) => {
    const peer = peerRef.current;
    if (!peer || !targetPeerId) return;

    const localScreen = screenStreamRef.current;
    if (localScreen && !screenCallRef.current) {
      const call = peer.call(targetPeerId, localScreen, {
        metadata: { kind: 'screen' },
      });
      screenCallRef.current = call;
      call.on('close', () => {
        if (screenCallRef.current === call) {
          screenCallRef.current = null;
        }
      });
      // Apply selected quality preset once peerConnection exists
      window.setTimeout(() => {
        applyVideoQualityToCall(call, qualityPresetRef.current);
      }, 600);
    }

    const localMic = localMicStreamRef.current;
    if (localMic && !audioOutCallRef.current) {
      const aCall = peer.call(targetPeerId, localMic, {
        metadata: { kind: 'audio-host' },
      });
      audioOutCallRef.current = aCall;
      aCall.on('close', () => {
        if (audioOutCallRef.current === aCall) {
          audioOutCallRef.current = null;
        }
      });
    }
  }, []);

  // Una transferencia cortada no puede quedarse «recibiendo» para siempre
  const failPendingFiles = useCallback(() => {
    incomingFilesRef.current.clear();
    setFiles((prev) =>
      prev.some((f) => f.status === 'transferring')
        ? prev.map((f) =>
            f.status === 'transferring'
              ? {
                  ...f,
                  status: 'error',
                  errorMessage: 'Se cortó la conexión antes de terminar la transferencia.',
                }
              : f
          )
        : prev
    );
  }, []);

  const cleanupMediaAndConnections = useCallback(
    (options?: { destroyPeer?: boolean; keepLocalScreen?: boolean }) => {
      clearConnectTimeout();

      if (screenCallRef.current) {
        try {
          screenCallRef.current.close();
        } catch {
          // Ignore
        }
        screenCallRef.current = null;
      }

      if (audioOutCallRef.current) {
        try {
          audioOutCallRef.current.close();
        } catch {
          // Ignore
        }
        audioOutCallRef.current = null;
      }

      if (audioInCallRef.current) {
        try {
          audioInCallRef.current.close();
        } catch {
          // Ignore
        }
        audioInCallRef.current = null;
      }

      if (dataConnRef.current) {
        try {
          dataConnRef.current.close();
        } catch {
          // Ignore
        }
        dataConnRef.current = null;
      }

      if (!options?.keepLocalScreen) {
        stopStreamTracks(screenStreamRef.current);
        screenStreamRef.current = null;
        setScreenStream(null);
        setIsScreenSharing(false);
        setIsScreenPaused(false);
      }

      stopStreamTracks(localMicStreamRef.current);
      localMicStreamRef.current = null;
      setIsMicEnabled(false);

      stopStreamTracks(remoteVideoStreamRef.current);
      remoteVideoStreamRef.current = null;
      setRemoteVideoStream(null);

      stopStreamTracks(remoteAudioStreamRef.current);
      remoteAudioStreamRef.current = null;
      setRemoteAudioStream(null);

      approvedRef.current = false;
      setPendingJoinRequest(null);
      setConnectedViewerName('');
      setIsRemoteMicEnabled(false);
      setIsRemoteScreenPaused(false);
      setIsRemoteRecording(false);
      setIsDataChannelOpen(false);
      setConnectedPeerId('');
      setLaserPointer(null);
      setAnnotations([]);
      setRtcStats(EMPTY_STATS);
      prevByteSampleRef.current = null;
      failPendingFiles();

      if (options?.destroyPeer !== false && peerRef.current) {
        try {
          peerRef.current.destroy();
        } catch {
          // Ignore
        }
        peerRef.current = null;
      }
    },
    [clearConnectTimeout, failPendingFiles]
  );

  const handleIncomingData = useCallback(
    (raw: unknown, conn: DataConnection) => {
      const isHost = modeRef.current === 'host';
      const msg = parseDataMessage(raw, isHost ? 'viewer' : 'host');
      if (!msg) return;

      // Solo cuenta la conexión en curso y, hasta la aprobación, solo el saludo
      if (dataConnRef.current !== conn) return;
      if (!approvedRef.current && msg.type !== 'join-accepted' && msg.type !== 'join-rejected') {
        return;
      }

      switch (msg.type) {
        case 'join-accepted': {
          if (modeRef.current !== 'viewer') break;
          // Extend/reset timeout while waiting for video stream after approval
          approvedRef.current = true;
          playSoundCue('connected', soundEnabledRef.current);
          sendDataMessage({ type: 'request-stream' });
          // El vídeo puede llegar antes que este aviso
          if (statusRef.current === 'connected') break;
          clearConnectTimeout();
          setStatusNote('Solicitud aprobada. Estableciendo vídeo...');
          // If host hasn't started sharing yet, still transition cleanly to connected DataChannel
          connectTimeoutRef.current = setTimeout(() => {
            if (statusRef.current === 'awaiting-approval') {
              setStatus('connected');
              setStatusNote('Conectado con la persona. Esperando a que comparta su pantalla...');
            }
          }, 3000);
          break;
        }
        case 'join-rejected': {
          if (modeRef.current !== 'viewer') break;
          clearConnectTimeout();
          cleanupMediaAndConnections({ destroyPeer: true });
          setError(
            msg.payload.reason === 'busy'
              ? {
                  code: 'rejected',
                  title: 'Sesión ocupada',
                  message:
                    'Ya hay otra persona conectada o esperando en esa sesión. Prueba de nuevo en unos segundos.',
                }
              : {
                  code: 'rejected',
                  title: 'Conexión rechazada',
                  message: 'La otra persona rechazó la solicitud de acceso a su sesión.',
                }
          );
          setStatus('error');
          break;
        }
        case 'chat': {
          const incoming = msg.payload;
          setMessages((prev) => {
            const next = appendChatMessage(prev, incoming);
            if (next.length > prev.length) {
              playSoundCue('message', soundEnabledRef.current);
            }
            return next;
          });
          break;
        }
        case 'mic-state': {
          setIsRemoteMicEnabled(msg.payload.enabled);
          break;
        }
        case 'laser-move': {
          const now = Date.now();
          setLaserPointer({
            x: msg.payload.x,
            y: msg.payload.y,
            color: msg.payload.color,
            updatedAt: now,
            expiresAt: now + LASER_TTL_MS,
            pulse: msg.payload.pulse,
          });
          break;
        }
        case 'annotation-stroke': {
          const incomingStroke = msg.payload;
          const now = Date.now();
          setAnnotations((prev) => {
            if (prev.some((s) => s.id === incomingStroke.id)) return prev;
            const pruned = pruneExpiredStrokes(prev, now);
            return [...pruned, incomingStroke].slice(-MAX_ACTIVE_STROKES);
          });
          break;
        }
        case 'annotation-clear': {
          setAnnotations([]);
          setLaserPointer(null);
          break;
        }
        case 'screen-paused': {
          setIsRemoteScreenPaused(msg.payload.paused);
          break;
        }
        case 'recording-state': {
          setIsRemoteRecording(msg.payload.active);
          break;
        }
        case 'request-stream': {
          if (modeRef.current !== 'host') break;
          initiateHostMediaCalls(conn.peer);
          break;
        }
        case 'file-start': {
          const { id, name, size, mimeType, totalChunks, timestamp } = msg.payload;
          if (incomingFilesRef.current.has(id)) return;
          incomingFilesRef.current.set(id, {
            id,
            name,
            size,
            totalChunks,
            receivedChunks: 0,
            receivedBytes: 0,
            chunks: new Array<ArrayBuffer>(totalChunks),
            timestamp,
          });
          setFiles((prev) => {
            if (prev.some((f) => f.id === id)) return prev;
            return [
              ...prev,
              {
                id,
                name,
                size,
                mimeType: mimeType || 'application/octet-stream',
                direction: 'received',
                status: 'transferring',
                progress: 0,
                timestamp,
              },
            ];
          });
          break;
        }
        case 'file-chunk': {
          const { id, index, chunk } = msg.payload;
          const buffer = incomingFilesRef.current.get(id);
          if (!buffer) return;
          if (index >= buffer.totalChunks || buffer.chunks[index]) return;
          buffer.chunks[index] = chunk;
          buffer.receivedChunks += 1;
          buffer.receivedBytes += chunk.byteLength;
          const progress = calculateTransferProgress(buffer.receivedChunks, buffer.totalChunks);
          setFiles((prev) =>
            prev.map((item) => (item.id === id ? { ...item, progress } : item))
          );
          break;
        }
        case 'file-end': {
          const { id } = msg.payload;
          const buffer = incomingFilesRef.current.get(id);
          if (!buffer) return;
          incomingFilesRef.current.delete(id);
          if (
            buffer.receivedChunks !== buffer.totalChunks ||
            buffer.receivedBytes !== buffer.size
          ) {
            setFiles((prev) =>
              prev.map((item) =>
                item.id === id
                  ? {
                      ...item,
                      status: 'error',
                      errorMessage: 'El archivo llegó incompleto. Pide que te lo envíen otra vez.',
                    }
                  : item
              )
            );
            break;
          }
          // Tipo neutro: un HTML recibido no debe poder abrirse con el origen de la app
          const blob = new Blob(buffer.chunks, { type: 'application/octet-stream' });
          const blobUrl = URL.createObjectURL(blob);
          blobUrlsRef.current.push(blobUrl);
          setFiles((prev) =>
            prev.map((item) =>
              item.id === id
                ? { ...item, status: 'completed', progress: 100, blobUrl }
                : item
            )
          );
          playSoundCue('file', soundEnabledRef.current);
          break;
        }
        case 'session-ended': {
          const note =
            msg.payload.reason === 'host_stopped'
              ? 'La persona dejó de compartir su pantalla.'
              : msg.payload.sender === 'host'
                ? 'La persona finalizó la sesión de soporte.'
                : 'El técnico se desconectó de la sesión.';
          recordSummaryIfConnected();
          if (modeRef.current === 'host') {
            cleanupMediaAndConnections({ destroyPeer: false, keepLocalScreen: true });
            setStatus(screenStreamRef.current ? 'waiting' : 'disconnected');
            setStatusNote(note);
          } else {
            cleanupMediaAndConnections({ destroyPeer: true });
            setStatus('disconnected');
            setStatusNote(note);
          }
          break;
        }
      }
    },
    [
      clearConnectTimeout,
      cleanupMediaAndConnections,
      initiateHostMediaCalls,
      recordSummaryIfConnected,
      sendDataMessage,
    ]
  );

  const wireDataConnection = useCallback(
    (conn: DataConnection, role: 'host' | 'viewer') => {
      const claimSlot = () => {
        dataConnRef.current = conn;
        approvedRef.current = false;
        setIsDataChannelOpen(true);
        setConnectedPeerId(conn.peer);
      };

      if (role === 'viewer') {
        dataConnRef.current = conn;
      } else {
        // Quien conecta y no se identifica no ocupa la sesión ni se queda colgado
        window.setTimeout(() => {
          if (dataConnRef.current !== conn) conn.close();
        }, JOIN_REQUEST_TIMEOUT_MS);
      }

      conn.on('open', () => {
        if (role === 'viewer') {
          if (dataConnRef.current !== conn) return;
          claimSlot();
          setError(null);
          // Reset connection timeout to allow time for host explicit approval
          clearConnectTimeout();
          setStatus('awaiting-approval');
          setStatusNote('Esperando a que la otra persona acepte tu solicitud...');
          connectTimeoutRef.current = setTimeout(() => {
            if (statusRef.current === 'awaiting-approval') {
              cleanupMediaAndConnections({ destroyPeer: true });
              setError({
                code: 'timeout',
                title: 'Sin respuesta a la solicitud',
                message:
                  'La otra persona no respondió a la solicitud de acceso a tiempo. Intenta conectar de nuevo.',
              });
              setStatus('error');
            }
          }, APPROVAL_TIMEOUT_MS);

          sendDataMessage({
            type: 'join-request',
            payload: {
              viewerName: viewerNameRef.current,
            },
          });
        }
      });

      conn.on('data', (data) => {
        if (role === 'host') {
          const msg = parseDataMessage(data, 'viewer');
          if (msg?.type === 'join-request') {
            if (dataConnRef.current === conn) return;
            // Una sesión en curso, o una solicitud pendiente, nunca se desplaza
            if (dataConnRef.current?.open) {
              conn.send({ type: 'join-rejected', payload: { reason: 'busy' } });
              window.setTimeout(() => conn.close(), 500);
              return;
            }
            claimSlot();
            setPendingJoinRequest({
              viewerName: msg.payload.viewerName || 'Un técnico',
              requestedAt: Date.now(),
            });
            playSoundCue('join-request', soundEnabledRef.current);
            return;
          }
        }
        handleIncomingData(data, conn);
      });

      conn.on('close', () => {
        if (dataConnRef.current === conn) {
          dataConnRef.current = null;
          setIsDataChannelOpen(false);
          setIsRemoteMicEnabled(false);
          setIsRemoteRecording(false);
          setLaserPointer(null);
          setAnnotations([]);
          setConnectedPeerId('');
          setPendingJoinRequest(null);
          failPendingFiles();
          if (modeRef.current === 'host') {
            if (audioInCallRef.current) {
              try {
                audioInCallRef.current.close();
              } catch {
                // Ignore
              }
              audioInCallRef.current = null;
              remoteAudioStreamRef.current = null;
              setRemoteAudioStream(null);
            }
            if (screenCallRef.current) {
              try {
                screenCallRef.current.close();
              } catch {
                // Ignore
              }
              screenCallRef.current = null;
            }
            if (audioOutCallRef.current) {
              try {
                audioOutCallRef.current.close();
              } catch {
                // Ignore
              }
              audioOutCallRef.current = null;
            }
            const wasConnected = approvedRef.current;
            approvedRef.current = false;
            setConnectedViewerName('');
            if (wasConnected) {
              recordSummaryIfConnected();
              setStatus(screenStreamRef.current ? 'waiting' : 'idle');
              setStatusNote('El técnico cerró la conexión.');
            }
          } else if (modeRef.current === 'viewer') {
            clearConnectTimeout();
            if (statusRef.current === 'connected') {
              recordSummaryIfConnected();
            }
            setStatus((prev) =>
              prev === 'connected' || prev === 'connecting' || prev === 'awaiting-approval'
                ? 'disconnected'
                : prev
            );
            setStatusNote((prev) => prev || 'Se cerró la conexión con el equipo remoto.');
          }
        }
      });

      conn.on('error', () => {
        if (modeRef.current === 'viewer' && dataConnRef.current === conn) {
          clearConnectTimeout();
          setError(mapPeerErrorToSpanish('network'));
          setStatus('error');
        }
      });
    },
    [
      clearConnectTimeout,
      cleanupMediaAndConnections,
      failPendingFiles,
      handleIncomingData,
      recordSummaryIfConnected,
      sendDataMessage,
    ]
  );

  const initHostPeer = useCallback(
    (desiredDisplayId?: string) => {
      cleanupMediaAndConnections({
        destroyPeer: true,
        keepLocalScreen: Boolean(screenStreamRef.current),
      });
      setError(null);
      setStatusNote('');

      const nextDisplayId = desiredDisplayId
        ? normalizeSessionId(desiredDisplayId)
        : generateSessionId();
      setSessionId(nextDisplayId);
      setStatus('initializing');

      const brokerId = toPeerBrokerId(nextDisplayId);
      const iceServers = buildIceServers(turnConfigRef.current);

      const peer = new Peer(brokerId, {
        config: { iceServers },
      });
      peerRef.current = peer;
      let reconnectDelay = RECONNECT_MIN_MS;

      peer.on('open', () => {
        if (peerRef.current !== peer) return;
        hostRetryCountRef.current = 0;
        reconnectDelay = RECONNECT_MIN_MS;
        // Al recuperar la señalización, una sesión en curso sigue como estaba
        if (approvedRef.current && dataConnRef.current?.open) return;
        setError((prev) => (prev?.code === 'network' ? null : prev));
        setStatus(screenStreamRef.current ? 'waiting' : 'idle');
      });

      peer.on('connection', (conn) => {
        if (peerRef.current !== peer) return;
        wireDataConnection(conn, 'host');
      });

      peer.on('call', (call) => {
        if (peerRef.current !== peer) return;
        if (!approvedRef.current || call.peer !== dataConnRef.current?.peer) {
          call.close();
          return;
        }
        audioInCallRef.current = call;
        call.answer();
        call.on('stream', (stream) => {
          remoteAudioStreamRef.current = stream;
          setRemoteAudioStream(stream);
        });
        call.on('close', () => {
          if (audioInCallRef.current === call) {
            audioInCallRef.current = null;
            remoteAudioStreamRef.current = null;
            setRemoteAudioStream(null);
          }
        });
      });

      peer.on('error', (err) => {
        if (peerRef.current !== peer) return;
        const type = err?.type || 'network';
        // Con la sesión establecida el servidor de señalización ya no hace falta
        if (approvedRef.current && dataConnRef.current?.open) return;
        // El técnico se fue mientras se le llamaba: se puede seguir esperando
        if (type === 'peer-unavailable') return;
        if (type === 'unavailable-id' && hostRetryCountRef.current < 3) {
          hostRetryCountRef.current += 1;
          initHostPeer(generateSessionId());
          return;
        }
        setError(mapPeerErrorToSpanish(type, nextDisplayId));
        setStatus('error');
      });

      peer.on('disconnected', () => {
        if (peerRef.current !== peer) return;
        window.setTimeout(() => {
          if (peerRef.current === peer) reconnectPeer(peer);
        }, reconnectDelay);
        reconnectDelay = Math.min(reconnectDelay * 2, RECONNECT_MAX_MS);
      });
    },
    [cleanupMediaAndConnections, wireDataConnection]
  );

  useEffect(() => {
    initHostPeerRef.current = initHostPeer;
  }, [initHostPeer]);

  const enterHostMode = useCallback(() => {
    setMode('host');
    modeRef.current = 'host';
    setMessages([]);
    setFiles([]);
    setSessionDurationSec(0);
    setLastSessionSummary(null);
    revokeAllBlobUrls();
    hostRetryCountRef.current = 0;
    baseMessagesRef.current = 0;
    baseFilesRef.current = 0;
    initHostPeer();
  }, [initHostPeer, revokeAllBlobUrls]);

  const enterViewerMode = useCallback(
    (prefillSessionId?: string) => {
      cleanupMediaAndConnections({ destroyPeer: true });
      setMode('viewer');
      modeRef.current = 'viewer';
      setSessionId(prefillSessionId ? normalizeSessionId(prefillSessionId) : '');
      setMessages([]);
      setFiles([]);
      setSessionDurationSec(0);
      setLastSessionSummary(null);
      setError(null);
      setStatusNote('');
      revokeAllBlobUrls();
      setStatus('idle');
    },
    [cleanupMediaAndConnections, revokeAllBlobUrls]
  );

  const approveJoinRequest = useCallback(() => {
    const req = pendingJoinRef.current;
    const conn = dataConnRef.current;
    if (!req || !conn?.open) {
      setPendingJoinRequest(null);
      return;
    }

    approvedRef.current = true;
    viewerNameRef.current = req.viewerName;
    baseMessagesRef.current = messagesCountRef.current;
    baseFilesRef.current = filesCountRef.current;
    sessionDurationRef.current = 0;
    setConnectedViewerName(req.viewerName);
    setPendingJoinRequest(null);
    setSessionDurationSec(0);
    setLastSessionSummary(null);
    setStatus('connected');
    setStatusNote('Técnico conectado.');
    playSoundCue('connected', soundEnabledRef.current);

    sendDataMessage({ type: 'join-accepted' });
    if (isScreenPausedRef.current) {
      sendDataMessage({ type: 'screen-paused', payload: { paused: true } });
    }

    sendDataMessage({
      type: 'mic-state',
      payload: {
        sender: 'host',
        enabled: Boolean(localMicStreamRef.current?.getAudioTracks().some((t) => t.enabled)),
      },
    });

    initiateHostMediaCalls(conn.peer);
  }, [initiateHostMediaCalls, sendDataMessage]);

  const rejectJoinRequest = useCallback(() => {
    const conn = dataConnRef.current;
    setPendingJoinRequest(null);
    approvedRef.current = false;
    if (conn?.open) {
      sendDataMessage({
        type: 'join-rejected',
        payload: { reason: 'host_declined' },
      });
      window.setTimeout(() => {
        try {
          conn.close();
        } catch {
          // Ignore
        }
      }, 120);
    }
    setStatusNote('Has rechazado la solicitud de conexión.');
  }, [sendDataMessage]);

  const endSession = useCallback(
    (options?: { stayInMode?: boolean; note?: string }) => {
      if (dataConnRef.current?.open) {
        sendDataMessage({
          type: 'session-ended',
          payload: {
            sender: modeRef.current === 'host' ? 'host' : 'viewer',
            reason: 'manual',
          },
        });
      }

      const stayInMode = options?.stayInMode ?? true;
      if (stayInMode) {
        recordSummaryIfConnected();
      } else {
        setLastSessionSummary(null);
      }

      cleanupMediaAndConnections({
        destroyPeer: !stayInMode || modeRef.current === 'viewer',
      });
      setSessionDurationSec(0);

      if (options?.note) {
        setStatusNote(options.note);
      } else {
        setStatusNote('');
      }

      if (stayInMode) {
        if (modeRef.current === 'host') {
          setStatus('disconnected');
        } else {
          setStatus('idle');
        }
      } else {
        setMode('home');
        modeRef.current = 'home';
        setStatus('idle');
        setSessionId('');
        setMessages([]);
        setFiles([]);
        setError(null);
        revokeAllBlobUrls();
      }
    },
    [cleanupMediaAndConnections, recordSummaryIfConnected, revokeAllBlobUrls, sendDataMessage]
  );

  const goHome = useCallback(() => {
    endSession({ stayInMode: false });
  }, [endSession]);

  const regenerateSessionId = useCallback(() => {
    if (modeRef.current !== 'host') return;
    initHostPeer(generateSessionId());
  }, [initHostPeer]);

  const startScreenShare = useCallback(
    async (includeMic: boolean) => {
      setError(null);
      setStatusNote('');

      if (!supportsScreenCapture()) {
        setError({
          code: 'screen-unsupported',
          title: 'Navegador no compatible',
          message:
            'Tu navegador no soporta la captura de pantalla (getDisplayMedia). Esto es común en navegadores móviles. Prueba desde un ordenador con Chrome, Edge o Firefox.',
        });
        return;
      }

      let displayStream: MediaStream;
      try {
        const videoConstraints = {
          cursor: 'always',
        } as MediaTrackConstraints;
        displayStream = await navigator.mediaDevices.getDisplayMedia({
          video: videoConstraints,
          audio: false,
        });
      } catch (err) {
        setError(mapMediaErrorToSpanish(err, 'screen'));
        return;
      }

      // Salió de la sesión con el selector del navegador todavía abierto
      if (modeRef.current !== 'host') {
        stopStreamTracks(displayStream);
        return;
      }

      stopStreamTracks(screenStreamRef.current);
      screenStreamRef.current = displayStream;
      setIsScreenPaused(false);
      setScreenStream(displayStream);
      setIsScreenSharing(true);

      const videoTrack = displayStream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          if (dataConnRef.current?.open) {
            sendDataMessage({
              type: 'session-ended',
              payload: { sender: 'host', reason: 'host_stopped' },
            });
          }
          recordSummaryIfConnected();
          cleanupMediaAndConnections({ destroyPeer: false });
          setSessionDurationSec(0);
          setStatus('disconnected');
          setStatusNote('Dejaste de compartir tu pantalla desde el navegador.');
        };
      }

      if (!peerRef.current || peerRef.current.destroyed) {
        initHostPeer(sessionIdRef.current || generateSessionId());
      } else {
        setStatus(approvedRef.current && dataConnRef.current?.open ? 'connected' : 'waiting');
      }

      if (includeMic && !localMicStreamRef.current) {
        try {
          const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
          if (modeRef.current !== 'host' || !screenStreamRef.current) {
            stopStreamTracks(micStream);
            return;
          }
          localMicStreamRef.current = micStream;
          setIsMicEnabled(true);
          if (approvedRef.current && dataConnRef.current?.open && peerRef.current) {
            const aCall = peerRef.current.call(dataConnRef.current.peer, micStream, {
              metadata: { kind: 'audio-host' },
            });
            audioOutCallRef.current = aCall;
            sendDataMessage({
              type: 'mic-state',
              payload: { sender: 'host', enabled: true },
            });
          }
        } catch (micErr) {
          setError(mapMediaErrorToSpanish(micErr, 'mic'));
        }
      }

      if (approvedRef.current && dataConnRef.current?.open && peerRef.current) {
        initiateHostMediaCalls(dataConnRef.current.peer);
      }
    },
    [
      cleanupMediaAndConnections,
      initHostPeer,
      initiateHostMediaCalls,
      recordSummaryIfConnected,
      sendDataMessage,
    ]
  );

  const connectToHost = useCallback(
    (rawId: string, viewerName = '') => {
      setError(null);
      setStatusNote('');

      const normalized = normalizeSessionId(rawId);
      if (!isValidSessionId(normalized)) {
        setError({
          code: 'invalid-id',
          title: 'ID de sesión inválido',
          message: 'Introduce un código válido con formato SOP-123456 (o solo las 6 cifras).',
        });
        return;
      }

      cleanupMediaAndConnections({ destroyPeer: true });
      viewerNameRef.current = viewerName.trim();
      baseMessagesRef.current = 0;
      baseFilesRef.current = 0;
      setSessionId(normalized);
      setMessages([]);
      setFiles([]);
      setSessionDurationSec(0);
      setLastSessionSummary(null);
      revokeAllBlobUrls();
      setStatus('connecting');

      const iceServers = buildIceServers(turnConfigRef.current);
      const peer = new Peer({
        config: { iceServers },
      });
      peerRef.current = peer;
      const targetBrokerId = toPeerBrokerId(normalized);
      let reconnectDelay = RECONNECT_MIN_MS;

      connectTimeoutRef.current = setTimeout(() => {
        if (peerRef.current === peer) {
          cleanupMediaAndConnections({ destroyPeer: true });
          setError({
            code: 'timeout',
            title: 'Tiempo de espera agotado',
            message: `La sesión ${normalized} no respondió tras ${Math.round(CONNECTION_TIMEOUT_MS / 1000)} segundos. Verifica que la otra persona esté esperando o añade un servidor TURN en Ajustes de Red.`,
          });
          setStatus('error');
        }
      }, CONNECTION_TIMEOUT_MS);

      peer.on('open', () => {
        if (peerRef.current !== peer) return;
        reconnectDelay = RECONNECT_MIN_MS;
        // Tras una reconexión de la señalización no hay que volver a llamar
        if (dataConnRef.current) return;
        const conn = peer.connect(targetBrokerId, {
          reliable: true,
          metadata: { role: 'viewer' },
        });
        wireDataConnection(conn, 'viewer');
      });

      peer.on('call', (call) => {
        if (peerRef.current !== peer) return;
        if (call.peer !== targetBrokerId) {
          call.close();
          return;
        }
        const meta = (call.metadata || {}) as { kind?: string };

        if (meta.kind === 'audio-host') {
          audioInCallRef.current = call;
          call.answer();
          call.on('stream', (stream) => {
            remoteAudioStreamRef.current = stream;
            setRemoteAudioStream(stream);
          });
          call.on('close', () => {
            if (audioInCallRef.current === call) {
              audioInCallRef.current = null;
              remoteAudioStreamRef.current = null;
              setRemoteAudioStream(null);
            }
          });
          return;
        }

        screenCallRef.current = call;
        call.answer();
        call.on('stream', (stream) => {
          clearConnectTimeout();
          remoteVideoStreamRef.current = stream;
          setRemoteVideoStream(stream);
          setStatus('connected');
          setStatusNote('');
          setError(null);
        });
        call.on('close', () => {
          if (screenCallRef.current === call) {
            screenCallRef.current = null;
            remoteVideoStreamRef.current = null;
            setRemoteVideoStream(null);
            recordSummaryIfConnected();
            setStatus((prev) => (prev === 'connected' ? 'disconnected' : prev));
            setStatusNote((prev) => prev || 'La transmisión de pantalla finalizó.');
          }
        });
      });

      peer.on('error', (err) => {
        if (peerRef.current !== peer) return;
        // Con el canal directo abierto, un fallo de la señalización no corta la sesión
        if (dataConnRef.current?.open) return;
        clearConnectTimeout();
        const type = err?.type || 'network';
        setError(mapPeerErrorToSpanish(type, normalized));
        setStatus('error');
        cleanupMediaAndConnections({ destroyPeer: true });
      });

      peer.on('disconnected', () => {
        if (peerRef.current !== peer) return;
        window.setTimeout(() => {
          if (peerRef.current === peer) reconnectPeer(peer);
        }, reconnectDelay);
        reconnectDelay = Math.min(reconnectDelay * 2, RECONNECT_MAX_MS);
      });
    },
    [
      clearConnectTimeout,
      cleanupMediaAndConnections,
      recordSummaryIfConnected,
      revokeAllBlobUrls,
      wireDataConnection,
    ]
  );

  const toggleMic = useCallback(async () => {
    setError(null);

    if (localMicStreamRef.current) {
      const tracks = localMicStreamRef.current.getAudioTracks();
      const nextEnabled = !isMicEnabled;
      tracks.forEach((track) => {
        track.enabled = nextEnabled;
      });
      setIsMicEnabled(nextEnabled);
      sendDataMessage({
        type: 'mic-state',
        payload: {
          sender: modeRef.current === 'host' ? 'host' : 'viewer',
          enabled: nextEnabled,
        },
      });
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setError({
        code: 'mic-denied',
        title: 'Micrófono no compatible',
        message: 'Tu navegador no permite capturar audio del micrófono en esta página.',
      });
      return;
    }

    let micStream: MediaStream;
    try {
      micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      setError(mapMediaErrorToSpanish(err, 'mic'));
      return;
    }

    if (modeRef.current === 'home') {
      stopStreamTracks(micStream);
      return;
    }

    localMicStreamRef.current = micStream;
    setIsMicEnabled(true);

    const peer = peerRef.current;
    const remotePeerId = dataConnRef.current?.open ? dataConnRef.current.peer : '';
    if (peer && remotePeerId && !audioOutCallRef.current) {
      const kind = modeRef.current === 'host' ? 'audio-host' : 'audio-viewer';
      const call = peer.call(remotePeerId, micStream, { metadata: { kind } });
      audioOutCallRef.current = call;
      call.on('close', () => {
        if (audioOutCallRef.current === call) {
          audioOutCallRef.current = null;
        }
      });
    }

    sendDataMessage({
      type: 'mic-state',
      payload: {
        sender: modeRef.current === 'host' ? 'host' : 'viewer',
        enabled: true,
      },
    });
  }, [isMicEnabled, sendDataMessage]);

  const toggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      saveSoundEnabled(next);
      return next;
    });
  }, []);

  const setQualityPreset = useCallback(async (preset: VideoQualityPreset) => {
    setQualityPresetState(preset);
    qualityPresetRef.current = preset;
    await applyVideoQualityToCall(screenCallRef.current, preset);
  }, []);

  const sendChatMessage = useCallback(
    (text: string): boolean => {
      const trimmed = text.trim();
      if (!trimmed || !dataConnRef.current?.open) return false;
      const msg: ChatMessage = {
        id: createMessageId(),
        sender: modeRef.current === 'host' ? 'host' : 'viewer',
        text: trimmed,
        timestamp: Date.now(),
      };
      const sent = sendDataMessage({ type: 'chat', payload: msg });
      if (sent) {
        setMessages((prev) => appendChatMessage(prev, msg));
      }
      return sent;
    },
    [sendDataMessage]
  );

  const sendFile = useCallback(
    async (file: File): Promise<boolean> => {
      setError(null);
      const sizeCheck = validateFileSize(file.size);
      if (!sizeCheck.valid) {
        if (sizeCheck.error) setError(sizeCheck.error);
        return false;
      }

      const conn = dataConnRef.current;
      if (!conn || !conn.open) {
        setError({
          code: 'network',
          title: 'Sin conexión activa',
          message: 'Debes estar conectado con la otra persona para enviar archivos P2P.',
        });
        return false;
      }

      const id = createMessageId();
      const totalChunks = Math.max(1, Math.ceil(file.size / FILE_CHUNK_SIZE_BYTES));
      const timestamp = Date.now();
      const mimeType = file.type || 'application/octet-stream';

      setFiles((prev) => [
        ...prev,
        {
          id,
          name: file.name,
          size: file.size,
          mimeType,
          direction: 'sent',
          status: 'transferring',
          progress: 0,
          timestamp,
        },
      ]);

      try {
        const buffer = await file.arrayBuffer();
        sendDataMessage({
          type: 'file-start',
          payload: {
            id,
            name: file.name,
            size: file.size,
            mimeType,
            totalChunks,
            timestamp,
          },
        });

        for (let i = 0; i < totalChunks; i += 1) {
          // Nunca seguir enviando a otra persona que se haya conectado después
          if (!conn.open || dataConnRef.current !== conn) {
            throw new Error('connection-lost');
          }
          const start = i * FILE_CHUNK_SIZE_BYTES;
          const end = Math.min(buffer.byteLength, start + FILE_CHUNK_SIZE_BYTES);
          const chunk = buffer.slice(start, end);
          await waitForDataChannelDrain(conn);
          if (dataConnRef.current !== conn) throw new Error('connection-lost');
          sendDataMessage({
            type: 'file-chunk',
            payload: { id, index: i, chunk },
          });

          if (i % 4 === 0 || i === totalChunks - 1) {
            const progress = calculateTransferProgress(i + 1, totalChunks);
            setFiles((prev) =>
              prev.map((item) => (item.id === id ? { ...item, progress } : item))
            );
          }
        }

        sendDataMessage({ type: 'file-end', payload: { id } });

        const localUrl = URL.createObjectURL(file);
        blobUrlsRef.current.push(localUrl);

        setFiles((prev) =>
          prev.map((item) =>
            item.id === id
              ? { ...item, status: 'completed', progress: 100, blobUrl: localUrl }
              : item
          )
        );
        return true;
      } catch {
        setFiles((prev) =>
          prev.map((item) =>
            item.id === id
              ? {
                  ...item,
                  status: 'error',
                  errorMessage: 'Se interrumpió el envío del archivo.',
                }
              : item
          )
        );
        return false;
      }
    },
    [sendDataMessage]
  );

  const sendLaserMove = useCallback(
    (x: number, y: number, color: AnnotationColor, pulse?: boolean) => {
      const now = Date.now();
      setLaserPointer({ x, y, color, updatedAt: now, expiresAt: now + LASER_TTL_MS, pulse });
      sendDataMessage({ type: 'laser-move', payload: { x, y, color, pulse } });
    },
    [sendDataMessage]
  );

  const sendAnnotationStroke = useCallback(
    (stroke: AnnotationStroke) => {
      const now = Date.now();
      setAnnotations((prev) => {
        const pruned = pruneExpiredStrokes(prev, now);
        return [...pruned, stroke].slice(-MAX_ACTIVE_STROKES);
      });
      sendDataMessage({ type: 'annotation-stroke', payload: stroke });
    },
    [sendDataMessage]
  );

  const clearAnnotations = useCallback(() => {
    setAnnotations([]);
    setLaserPointer(null);
    sendDataMessage({ type: 'annotation-clear' });
  }, [sendDataMessage]);

  const toggleScreenPause = useCallback(() => {
    const stream = screenStreamRef.current;
    if (!stream) return;
    const nextPaused = !isScreenPausedRef.current;
    isScreenPausedRef.current = nextPaused;
    stream.getVideoTracks().forEach((track) => {
      track.enabled = !nextPaused;
    });
    setIsScreenPaused(nextPaused);
    sendDataMessage({ type: 'screen-paused', payload: { paused: nextPaused } });
  }, [sendDataMessage]);

  const switchScreenSource = useCallback(async () => {
    setError(null);
    if (!supportsScreenCapture()) {
      setError({
        code: 'screen-unsupported',
        title: 'Navegador no compatible',
        message: 'Tu navegador no permite cambiar la fuente de pantalla.',
      });
      return;
    }

    let nextStream: MediaStream;
    try {
      const videoConstraints = { cursor: 'always' } as MediaTrackConstraints;
      nextStream = await navigator.mediaDevices.getDisplayMedia({
        video: videoConstraints,
        audio: false,
      });
    } catch (err) {
      setError(mapMediaErrorToSpanish(err, 'screen'));
      return;
    }

    const nextVideoTrack = nextStream.getVideoTracks()[0];
    // Si la sesión terminó con el selector abierto, no se empieza a capturar de nuevo
    if (!nextVideoTrack || !screenStreamRef.current) {
      stopStreamTracks(nextStream);
      return;
    }
    // La pausa de privacidad se mantiene hasta que la persona la quite
    nextVideoTrack.enabled = !isScreenPausedRef.current;

    nextVideoTrack.onended = () => {
      if (dataConnRef.current?.open) {
        sendDataMessage({
          type: 'session-ended',
          payload: { sender: 'host', reason: 'host_stopped' },
        });
      }
      recordSummaryIfConnected();
      cleanupMediaAndConnections({ destroyPeer: false });
      setSessionDurationSec(0);
      setStatus('disconnected');
      setStatusNote('Dejaste de compartir tu pantalla desde el navegador.');
    };

    // Replace active video track in-flight without disconnecting the viewer!
    const pc = screenCallRef.current?.peerConnection;
    const videoSender = pc?.getSenders().find((s) => s.track?.kind === 'video');
    if (videoSender && typeof videoSender.replaceTrack === 'function') {
      try {
        await videoSender.replaceTrack(nextVideoTrack);
      } catch {
        // Fallback: ignore if browser disallows replaceTrack
      }
    }

    stopStreamTracks(screenStreamRef.current);
    screenStreamRef.current = nextStream;
    setScreenStream(nextStream);
    await applyVideoQualityToCall(screenCallRef.current, qualityPresetRef.current);
  }, [cleanupMediaAndConnections, recordSummaryIfConnected, sendDataMessage]);

  const notifyRecordingState = useCallback(
    (active: boolean) => {
      sendDataMessage({
        type: 'recording-state',
        payload: {
          sender: modeRef.current === 'host' ? 'host' : 'viewer',
          active,
        },
      });
    },
    [sendDataMessage]
  );

  const clearError = useCallback(() => setError(null), []);
  const clearSummary = useCallback(() => setLastSessionSummary(null), []);

  useEffect(() => {
    return () => {
      cleanupMediaAndConnections({ destroyPeer: true });
      revokeAllBlobUrls();
    };
  }, [cleanupMediaAndConnections, revokeAllBlobUrls]);

  return {
    mode,
    status,
    sessionId,
    connectedPeerId,
    connectedViewerName,
    pendingJoinRequest,
    isScreenSharing,
    isScreenPaused,
    isRemoteScreenPaused,
    isRemoteRecording,
    isMicEnabled,
    isRemoteMicEnabled,
    isDataChannelOpen,
    screenStream,
    remoteVideoStream,
    remoteAudioStream,
    messages,
    files,
    laserPointer,
    annotations,
    qualityPreset,
    rtcStats,
    sessionDurationSec,
    lastSessionSummary,
    soundEnabled,
    error,
    statusNote,
    enterHostMode,
    enterViewerMode,
    goHome,
    regenerateSessionId,
    startScreenShare,
    switchScreenSource,
    toggleScreenPause,
    notifyRecordingState,
    connectToHost,
    approveJoinRequest,
    rejectJoinRequest,
    toggleMic,
    toggleSound,
    setQualityPreset,
    sendChatMessage,
    sendFile,
    sendLaserMove,
    sendAnnotationStroke,
    clearAnnotations,
    endSession,
    clearError,
    clearSummary,
  };
}
