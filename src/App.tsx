import { useEffect, useRef, useState } from 'react';
import { Settings2 } from 'lucide-react';
import { HomeView } from './components/HomeView';
import { HostView } from './components/HostView';
import { NetworkSettingsModal } from './components/NetworkSettingsModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SessionHistoryModal } from './components/SessionHistoryModal';
import { ViewerView } from './components/ViewerView';
import { usePeerSession } from './hooks/usePeerSession';
import { useSessionRecorder } from './hooks/useSessionRecorder';
import type { CustomTurnConfig, SessionHistoryEntry } from './types/session';
import {
  EMPTY_TURN_CONFIG,
  clearTurnConfig,
  loadTurnConfig,
  saveTurnConfig,
} from './utils/networkConfig';
import {
  appendSessionHistory,
  clearSessionHistory,
  loadPrivateNote,
  loadSessionHistory,
  removeSessionHistoryEntry,
  savePrivateNote,
  saveSessionHistory,
} from './utils/sessionHistory';
import { extractInviteIdFromSearch } from './utils/sessionUtils';

const BRAND_URL = 'https://www.unfantasmaenelsistema.com/';
const REPO_URL = 'https://github.com/unfantasmaenelsistema/GhostDesk';

export default function App() {
  const [turnConfig, setTurnConfig] = useState<CustomTurnConfig>(() => loadTurnConfig());
  const [isNetworkModalOpen, setIsNetworkModalOpen] = useState(false);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [historyEntries, setHistoryEntries] = useState<SessionHistoryEntry[]>(() =>
    loadSessionHistory()
  );
  const [privateNote, setPrivateNote] = useState('');

  const handledInviteRef = useRef(false);
  const lastRecordedSummaryRef = useRef<string | null>(null);

  const session = usePeerSession(turnConfig);
  const recorder = useSessionRecorder(session.notifyRecordingState);

  // Auto-open Viewer mode when visiting an invite link like ?id=SOP-482917
  useEffect(() => {
    if (handledInviteRef.current) return;
    handledInviteRef.current = true;
    const inviteId = extractInviteIdFromSearch(window.location.search);
    if (inviteId) {
      session.enterViewerMode(inviteId);
    }
  }, [session]);

  // Load private local notes whenever sessionId changes
  useEffect(() => {
    if (session.sessionId) {
      setPrivateNote(loadPrivateNote(session.sessionId));
    } else {
      setPrivateNote('');
    }
  }, [session.sessionId]);

  const handleChangePrivateNote = (value: string) => {
    setPrivateNote(value);
    if (session.sessionId) {
      savePrivateNote(session.sessionId, value);
    }
  };

  // Automatically save ended session summary into local browser history (deduped)
  useEffect(() => {
    const summary = session.lastSessionSummary;
    if (!summary) {
      lastRecordedSummaryRef.current = null;
      return;
    }
    const key = `${summary.sessionId}-${summary.durationSec}-${summary.messageCount}-${summary.fileCount}`;
    if (lastRecordedSummaryRef.current === key) return;
    lastRecordedSummaryRef.current = key;

    const entry: SessionHistoryEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      sessionId: summary.sessionId,
      role: session.mode === 'host' ? 'host' : 'viewer',
      peerName: summary.peerName,
      endedAt: Date.now(),
      durationSec: summary.durationSec,
      messageCount: summary.messageCount,
      fileCount: summary.fileCount,
      notes: loadPrivateNote(summary.sessionId) || undefined,
    };

    setHistoryEntries((prev) => {
      const next = appendSessionHistory(prev, entry);
      saveSessionHistory(next);
      return next;
    });
  }, [session.lastSessionSummary, session.mode]);

  // Stop local recording automatically when leaving active video session
  const activeVideoStream =
    session.mode === 'host' ? session.screenStream : session.remoteVideoStream;
  useEffect(() => {
    if (recorder.isRecording && !activeVideoStream) {
      recorder.stopRecording();
    }
  }, [activeVideoStream, recorder]);

  const handleStartRecording = () => {
    if (!activeVideoStream) return;
    recorder.startRecording(
      activeVideoStream,
      session.remoteAudioStream,
      session.sessionId
    );
  };

  const handleSaveTurnConfig = (nextConfig: CustomTurnConfig) => {
    setTurnConfig(nextConfig);
    saveTurnConfig(nextConfig);
  };

  const handleClearTurnConfig = () => {
    setTurnConfig({ ...EMPTY_TURN_CONFIG });
    clearTurnConfig();
  };

  const handleRemoveHistoryEntry = (id: string) => {
    setHistoryEntries((prev) => {
      const next = removeSessionHistoryEntry(prev, id);
      saveSessionHistory(next);
      return next;
    });
  };

  const handleClearHistory = () => {
    setHistoryEntries([]);
    clearSessionHistory();
  };

  const isActiveFullHeight =
    (session.mode === 'host' && (session.isScreenSharing || session.status === 'connected')) ||
    (session.mode === 'viewer' && (session.status === 'connected' || Boolean(session.remoteVideoStream)));

  return (
    <div
      className={`flex flex-col bg-slate-950 text-slate-100 ${
        isActiveFullHeight ? 'min-h-screen lg:h-screen lg:overflow-hidden' : 'min-h-screen'
      }`}
    >
      {/* Top Bar: clean single-row header */}
      <header className="flex shrink-0 items-center justify-between gap-4 border-b border-slate-800/80 bg-slate-950 px-5 py-3.5 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <a
            href={BRAND_URL}
            target="_blank"
            rel="noopener"
            title="Un Fantasma en el Sistema (se abre en otra pestaña)"
            className="shrink-0"
          >
            <img
              src={`${import.meta.env.BASE_URL}logo.png`}
              alt="Un Fantasma en el Sistema"
              width={36}
              height={36}
              className="h-9 w-9"
            />
          </a>
          <button
            type="button"
            onClick={() => {
              if (recorder.isRecording) recorder.stopRecording();
              session.goHome();
            }}
            className="text-lg font-semibold tracking-tight text-slate-50 transition-colors hover:text-cyan-400 whitespace-nowrap shrink-0"
          >
            GhostDesk
          </button>
        </div>

        <div className="flex items-center gap-2">
          <PWAInstallButton />
          <button
            type="button"
            onClick={() => setIsNetworkModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-cyan-500/50 hover:text-white whitespace-nowrap shrink-0"
          >
            <Settings2 className="h-4 w-4 text-cyan-400" aria-hidden="true" />
            <span className="sr-only sm:not-sr-only">Ajustes de Red</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      {session.mode === 'home' && (
        <HomeView
          onSelectHost={session.enterHostMode}
          onSelectViewer={() => session.enterViewerMode()}
          hasCustomTurn={turnConfig.enabled && Boolean(turnConfig.url)}
          historyCount={historyEntries.length}
          onOpenNetworkSettings={() => setIsNetworkModalOpen(true)}
          onOpenHistory={() => setIsHistoryModalOpen(true)}
        />
      )}

      {session.mode === 'host' && (
        <HostView
          sessionId={session.sessionId}
          status={session.status}
          connectedViewerName={session.connectedViewerName}
          pendingJoinRequest={session.pendingJoinRequest}
          isScreenSharing={session.isScreenSharing}
          isScreenPaused={session.isScreenPaused}
          isRemoteRecording={session.isRemoteRecording}
          isRecording={recorder.isRecording}
          recordingSeconds={recorder.recordingSeconds}
          isRecorderSupported={recorder.isSupported}
          recorderError={recorder.recorderError}
          isMicEnabled={session.isMicEnabled}
          isRemoteMicEnabled={session.isRemoteMicEnabled}
          isDataChannelOpen={session.isDataChannelOpen}
          screenStream={session.screenStream}
          remoteAudioStream={session.remoteAudioStream}
          messages={session.messages}
          files={session.files}
          privateNote={privateNote}
          laserPointer={session.laserPointer}
          annotations={session.annotations}
          qualityPreset={session.qualityPreset}
          rtcStats={session.rtcStats}
          sessionDurationSec={session.sessionDurationSec}
          lastSessionSummary={session.lastSessionSummary}
          soundEnabled={session.soundEnabled}
          error={session.error}
          statusNote={session.statusNote}
          onGoHome={() => {
            if (recorder.isRecording) recorder.stopRecording();
            session.goHome();
          }}
          onRegenerateId={session.regenerateSessionId}
          onStartShare={session.startScreenShare}
          onSwitchScreenSource={session.switchScreenSource}
          onToggleScreenPause={session.toggleScreenPause}
          onStartRecording={handleStartRecording}
          onStopRecording={recorder.stopRecording}
          onClearRecorderError={recorder.clearRecorderError}
          onApproveJoin={session.approveJoinRequest}
          onRejectJoin={session.rejectJoinRequest}
          onToggleMic={session.toggleMic}
          onToggleSound={session.toggleSound}
          onChangeQuality={session.setQualityPreset}
          onClearAnnotations={session.clearAnnotations}
          onEndSession={() => {
            if (recorder.isRecording) recorder.stopRecording();
            session.endSession({
              stayInMode: true,
              note: 'Has finalizado la sesión de soporte y detenido la compartición de pantalla.',
            });
          }}
          onSendMessage={session.sendChatMessage}
          onSendFile={session.sendFile}
          onChangePrivateNote={handleChangePrivateNote}
          onClearError={session.clearError}
          onClearSummary={session.clearSummary}
        />
      )}

      {session.mode === 'viewer' && (
        <ViewerView
          sessionId={session.sessionId}
          status={session.status}
          isRemoteScreenPaused={session.isRemoteScreenPaused}
          isRemoteRecording={session.isRemoteRecording}
          isRecording={recorder.isRecording}
          recordingSeconds={recorder.recordingSeconds}
          isRecorderSupported={recorder.isSupported}
          recorderError={recorder.recorderError}
          isMicEnabled={session.isMicEnabled}
          isRemoteMicEnabled={session.isRemoteMicEnabled}
          isDataChannelOpen={session.isDataChannelOpen}
          remoteVideoStream={session.remoteVideoStream}
          remoteAudioStream={session.remoteAudioStream}
          messages={session.messages}
          files={session.files}
          privateNote={privateNote}
          laserPointer={session.laserPointer}
          annotations={session.annotations}
          rtcStats={session.rtcStats}
          sessionDurationSec={session.sessionDurationSec}
          lastSessionSummary={session.lastSessionSummary}
          soundEnabled={session.soundEnabled}
          error={session.error}
          statusNote={session.statusNote}
          onGoHome={() => {
            if (recorder.isRecording) recorder.stopRecording();
            session.goHome();
          }}
          onConnect={session.connectToHost}
          onToggleMic={session.toggleMic}
          onToggleSound={session.toggleSound}
          onStartRecording={handleStartRecording}
          onStopRecording={recorder.stopRecording}
          onClearRecorderError={recorder.clearRecorderError}
          onLaserMove={session.sendLaserMove}
          onStrokeComplete={session.sendAnnotationStroke}
          onClearAnnotations={session.clearAnnotations}
          onDisconnect={() => {
            if (recorder.isRecording) recorder.stopRecording();
            session.endSession({
              stayInMode: true,
              note: 'Te has desconectado de la sesión remota.',
            });
          }}
          onSendMessage={session.sendChatMessage}
          onSendFile={session.sendFile}
          onChangePrivateNote={handleChangePrivateNote}
          onClearError={session.clearError}
          onClearSummary={session.clearSummary}
        />
      )}

      {!isActiveFullHeight && (
        <footer className="shrink-0 border-t border-slate-800/80 px-6 py-5 text-center text-xs text-slate-400">
          GhostDesk es un proyecto de{' '}
          <a
            href={BRAND_URL}
            target="_blank"
            rel="noopener"
            className="font-medium text-cyan-400 underline-offset-4 hover:underline"
          >
            Un Fantasma en el Sistema
          </a>
          {' · '}
          <a
            href={REPO_URL}
            target="_blank"
            rel="noopener"
            className="underline-offset-4 hover:text-cyan-400 hover:underline"
          >
            Código en GitHub
          </a>
        </footer>
      )}

      <NetworkSettingsModal
        isOpen={isNetworkModalOpen}
        config={turnConfig}
        onClose={() => setIsNetworkModalOpen(false)}
        onSave={handleSaveTurnConfig}
        onClear={handleClearTurnConfig}
      />

      <SessionHistoryModal
        isOpen={isHistoryModalOpen}
        entries={historyEntries}
        onClose={() => setIsHistoryModalOpen(false)}
        onRemoveEntry={handleRemoveHistoryEntry}
        onClearAll={handleClearHistory}
      />

      <OfflineIndicator />
    </div>
  );
}
