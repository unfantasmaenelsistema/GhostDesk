export type AppMode = 'home' | 'host' | 'viewer';

export type ConnectionStatus =
  | 'idle'
  | 'initializing'
  | 'waiting'
  | 'connecting'
  | 'awaiting-approval'
  | 'connected'
  | 'disconnected'
  | 'error';

export type VideoFitMode = 'contain' | 'original';

export type SidePanelTab = 'chat' | 'files' | 'notes';

export type VideoQualityPreset = 'saver' | 'balanced' | 'sharp';

export type AnnotationTool = 'none' | 'laser' | 'draw';

export type AnnotationColor = '#22d3ee' | '#34d399' | '#fb7185' | '#fbbf24';

export interface CustomTurnConfig {
  enabled: boolean;
  url: string;
  username: string;
  credential: string;
}

export interface ChatMessage {
  id: string;
  sender: 'host' | 'viewer';
  text: string;
  timestamp: number;
}

export type FileTransferDirection = 'sent' | 'received';

export type FileTransferStatus = 'transferring' | 'completed' | 'error';

export interface SharedFileItem {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  direction: FileTransferDirection;
  status: FileTransferStatus;
  progress: number; // 0 to 100
  timestamp: number;
  blobUrl?: string;
  errorMessage?: string;
}

export interface PendingJoinRequest {
  viewerPeerId: string;
  viewerName: string;
  requestedAt: number;
}

export interface WebRtcStatsSnapshot {
  width: number | null;
  height: number | null;
  fps: number | null;
  rttMs: number | null;
  bitrateKbps: number | null;
}

export interface NormalizedPoint {
  x: number; // 0..1 relative to video frame
  y: number; // 0..1 relative to video frame
}

export interface AnnotationStroke {
  id: string;
  color: AnnotationColor;
  points: NormalizedPoint[];
  createdAt: number;
  expiresAt: number;
}

export interface LaserPointerState {
  x: number;
  y: number;
  color: AnnotationColor;
  updatedAt: number;
  expiresAt: number;
  pulse?: boolean;
}

export interface SessionSummary {
  sessionId: string;
  durationSec: number;
  messageCount: number;
  fileCount: number;
}

export interface SessionHistoryEntry {
  id: string;
  sessionId: string;
  role: 'host' | 'viewer';
  peerName: string;
  endedAt: number;
  durationSec: number;
  messageCount: number;
  fileCount: number;
  notes?: string;
}

export interface SessionError {
  code:
    | 'screen-unsupported'
    | 'screen-denied'
    | 'mic-denied'
    | 'invalid-id'
    | 'peer-unavailable'
    | 'rejected'
    | 'timeout'
    | 'network'
    | 'file-too-large'
    | 'generic';
  title: string;
  message: string;
}

// Protocol messages transmitted over PeerJS DataConnection
export type DataMessage =
  | { type: 'chat'; payload: ChatMessage }
  | {
      type: 'join-request';
      payload: {
        viewerPeerId: string;
        viewerName: string;
      };
    }
  | {
      type: 'join-accepted';
      payload: {
        sessionId: string;
      };
    }
  | {
      type: 'join-rejected';
      payload: {
        reason?: string;
      };
    }
  | {
      type: 'file-start';
      payload: {
        id: string;
        name: string;
        size: number;
        mimeType: string;
        totalChunks: number;
        timestamp: number;
      };
    }
  | {
      type: 'file-chunk';
      payload: {
        id: string;
        index: number;
        chunk: ArrayBuffer;
      };
    }
  | {
      type: 'file-end';
      payload: {
        id: string;
      };
    }
  | {
      type: 'mic-state';
      payload: {
        sender: 'host' | 'viewer';
        enabled: boolean;
      };
    }
  | {
      type: 'laser-move';
      payload: {
        x: number;
        y: number;
        color: AnnotationColor;
        pulse?: boolean;
      };
    }
  | {
      type: 'annotation-stroke';
      payload: AnnotationStroke;
    }
  | {
      type: 'annotation-clear';
    }
  | {
      type: 'screen-paused';
      payload: {
        paused: boolean;
      };
    }
  | {
      type: 'recording-state';
      payload: {
        sender: 'host' | 'viewer';
        active: boolean;
      };
    }
  | {
      type: 'session-ended';
      payload: {
        sender: 'host' | 'viewer';
        reason: 'manual' | 'host_stopped';
      };
    }
  | {
      type: 'request-stream';
      payload: {
        viewerPeerId: string;
      };
    };
