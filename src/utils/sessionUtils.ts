import type { ChatMessage, SessionError } from '../types/session';

export const SESSION_PREFIX = 'SOP';
export const SESSION_DIGITS = 6;
export const PEER_ID_NAMESPACE = 'ghostdesk-v2-';
export const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB
export const FILE_CHUNK_SIZE_BYTES = 64 * 1024; // 64 KB chunks safe for WebRTC SCTP
export const CONNECTION_TIMEOUT_MS = 14000;

function secureRandom(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
}

/**
 * Genera un código fácil de dictar, como «SOP-482917». Son seis cifras porque el
 * servidor de señalización es público y con cuatro se podían recorrer todas.
 */
export function generateSessionId(randomFn: () => number = secureRandom): string {
  const min = 10 ** (SESSION_DIGITS - 1);
  return `${SESSION_PREFIX}-${Math.floor(min + randomFn() * 9 * min)}`;
}

/**
 * Normaliza lo que escribe la persona: «482917», «482 917», «sop482917»
 * y «  SOP 482917 » acaban en «SOP-482917».
 */
export function normalizeSessionId(input: string): string {
  const cleaned = input.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!cleaned) return '';

  const code = /^(?:SOP)?(\d{6})$/.exec(cleaned);
  if (code) return `${SESSION_PREFIX}-${code[1]}`;

  // Fallback for custom alphanumeric codes
  if (/^[A-Z]{2,5}\d{3,6}$/.test(cleaned)) {
    const match = /^([A-Z]{2,5})(\d{3,6})$/.exec(cleaned);
    if (match) return `${match[1]}-${match[2]}`;
  }

  return cleaned;
}

export function isValidSessionId(input: string): boolean {
  const normalized = normalizeSessionId(input);
  return /^SOP-\d{6}$/.test(normalized);
}

/**
 * Converts a display session ID ("SOP-482917") to a namespaced PeerJS ID
 * to avoid collisions on the public PeerJS signaling broker.
 */
export function toPeerBrokerId(displayId: string): string {
  const normalized = normalizeSessionId(displayId).toLowerCase();
  return `${PEER_ID_NAMESPACE}${normalized}`;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb < 10 ? mb.toFixed(2) : mb.toFixed(1)} MB`;
}

export function formatMessageTime(timestamp: number): string {
  try {
    return new Date(timestamp).toLocaleTimeString('es-ES', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function validateFileSize(sizeBytes: number): { valid: boolean; error?: SessionError } {
  if (sizeBytes <= 0) {
    return {
      valid: false,
      error: {
        code: 'generic',
        title: 'Archivo vacío',
        message: 'No es posible enviar un archivo vacío (0 bytes).',
      },
    };
  }
  if (sizeBytes > MAX_FILE_SIZE_BYTES) {
    return {
      valid: false,
      error: {
        code: 'file-too-large',
        title: 'Archivo demasiado grande',
        message: `El archivo pesa ${formatFileSize(sizeBytes)} y supera el límite máximo de 25 MB permitido para transferencia P2P.`,
      },
    };
  }
  return { valid: true };
}

export function calculateTransferProgress(receivedCount: number, totalChunks: number): number {
  if (totalChunks <= 0) return 100;
  return Math.min(100, Math.max(0, Math.round((receivedCount / totalChunks) * 100)));
}

/**
 * Adds a chat message idempotently (ignores duplicate IDs).
 */
export function appendChatMessage(list: ChatMessage[], incoming: ChatMessage): ChatMessage[] {
  if (list.some((m) => m.id === incoming.id)) {
    return list;
  }
  return [...list, incoming];
}

export function createMessageId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function mapMediaErrorToSpanish(err: unknown, context: 'screen' | 'mic'): SessionError {
  const name =
    typeof err === 'object' && err !== null && 'name' in err
      ? String((err as { name?: unknown }).name)
      : '';

  if (context === 'screen') {
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      return {
        code: 'screen-denied',
        title: 'Permiso de pantalla cancelado',
        message:
          'Cancelaste o denegaste el permiso para compartir tu pantalla. Puedes intentarlo de nuevo cuando estés listo.',
      };
    }
    if (name === 'AbortError') {
      return {
        code: 'screen-denied',
        title: 'Captura cancelada',
        message: 'La selección de pantalla se cerró antes de iniciar la compartición.',
      };
    }
    if (name === 'NotSupportedError' || name === 'TypeError') {
      return {
        code: 'screen-unsupported',
        title: 'Navegador no compatible',
        message:
          'Tu navegador no permite compartir la pantalla (frecuente en dispositivos móviles). Abre esta página desde un ordenador con Chrome, Edge o Firefox.',
      };
    }
    if (name === 'NotFoundError') {
      return {
        code: 'screen-unsupported',
        title: 'Sin fuente de vídeo',
        message: 'No se encontró ninguna pantalla o ventana disponible para capturar.',
      };
    }
    return {
      code: 'generic',
      title: 'No se pudo compartir la pantalla',
      message: 'Ocurrió un error al acceder a la captura de pantalla. Comprueba los permisos del navegador.',
    };
  }

  // Microphone context
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return {
      code: 'mic-denied',
      title: 'Permiso de micrófono denegado',
      message:
        'El navegador bloqueó el acceso al micrófono. La sesión puede continuar sin voz o puedes habilitar el micrófono en la barra de direcciones.',
    };
  }
  if (name === 'NotFoundError') {
    return {
      code: 'mic-denied',
      title: 'Micrófono no encontrado',
      message: 'No se detectó ningún micrófono conectado en este dispositivo.',
    };
  }
  return {
    code: 'mic-denied',
    title: 'Error de audio',
    message: 'No se pudo activar el micrófono. Verifica que otra aplicación no lo esté usando.',
  };
}

export function mapPeerErrorToSpanish(peerErrorType: string, sessionId?: string): SessionError {
  switch (peerErrorType) {
    case 'peer-unavailable':
      return {
        code: 'peer-unavailable',
        title: 'Sesión no encontrada',
        message: sessionId
          ? `No se encontró ninguna sesión activa con el ID ${sessionId}. Verifica el código dictado y confirma que la otra persona esté esperando.`
          : 'No se encontró la sesión solicitada. Verifica el ID introducido.',
      };
    case 'unavailable-id':
      return {
        code: 'network',
        title: 'ID de sesión en uso',
        message: 'Ese código de sesión está ocupado temporalmente. Se generará uno nuevo.',
      };
    case 'network':
    case 'disconnected':
    case 'socket-error':
    case 'socket-closed':
      return {
        code: 'network',
        title: 'Error de red',
        message:
          'Se perdió la conexión con el servidor de señalización P2P. Comprueba tu conexión a internet o añade un servidor TURN en Ajustes de Red.',
      };
    case 'browser-incompatible':
      return {
        code: 'screen-unsupported',
        title: 'Navegador incompatible con WebRTC',
        message: 'Actualiza tu navegador o usa Chrome, Edge o Firefox para establecer soporte remoto P2P.',
      };
    case 'ssl-unavailable':
      return {
        code: 'network',
        title: 'Se requiere conexión segura (HTTPS)',
        message: 'WebRTC requiere HTTPS para funcionar correctamente.',
      };
    default:
      return {
        code: 'network',
        title: 'Error de conexión P2P',
        message:
          'No se pudo completar la conexión directa. Si ambos estáis en redes corporativas restrictivas, configura un servidor TURN en Ajustes de Red.',
      };
  }
}

export function supportsScreenCapture(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices) &&
    typeof navigator.mediaDevices.getDisplayMedia === 'function'
  );
}

/**
 * Builds a direct invite link like "https://app.example/?id=SOP-482917".
 */
export function buildInviteUrl(origin: string, pathname: string, sessionId: string): string {
  const normalized = normalizeSessionId(sessionId);
  if (!normalized) return `${origin}${pathname}`;
  const cleanPath = pathname || '/';
  return `${origin}${cleanPath}?id=${encodeURIComponent(normalized)}`;
}

/**
 * Extracts and validates a session ID from a query string like "?id=482917" or "?id=SOP-482917".
 */
export function extractInviteIdFromSearch(search: string): string | null {
  try {
    const params = new URLSearchParams(search);
    const raw = params.get('id');
    if (!raw) return null;
    const normalized = normalizeSessionId(raw);
    return isValidSessionId(normalized) ? normalized : null;
  } catch {
    return null;
  }
}

export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

export function formatChatTranscript(
  sessionId: string,
  messages: ChatMessage[],
  role: 'host' | 'viewer'
): string {
  const header = [
    `GhostDesk — Transcripción de chat`,
    `Sesión: ${sessionId || 'Sin código'}`,
    `Mensajes: ${messages.length}`,
    `Exportado: ${new Date().toLocaleString('es-ES')}`,
    '----------------------------------------',
    '',
  ];

  const lines = messages.map((msg) => {
    const who =
      msg.sender === role
        ? 'Tú'
        : msg.sender === 'host'
          ? 'Persona guiada'
          : 'Técnico';
    const time = formatMessageTime(msg.timestamp);
    return `[${time}] ${who}: ${msg.text}`;
  });

  return [...header, ...lines].join('\n');
}
