import { useCallback, useEffect, useRef, useState } from 'react';

function pickSupportedMimeType(): string {
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  if (typeof MediaRecorder === 'undefined') return '';
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return '';
}

export interface UseSessionRecorderResult {
  isRecording: boolean;
  recordingSeconds: number;
  isSupported: boolean;
  recorderError: string | null;
  startRecording: (
    videoStream: MediaStream | null,
    audioStream: MediaStream | null,
    sessionId: string
  ) => boolean;
  stopRecording: () => void;
  clearRecorderError: () => void;
}

export function useSessionRecorder(
  onRecordingStateChange?: (active: boolean) => void
): UseSessionRecorderResult {
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recorderError, setRecorderError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const sessionIdRef = useRef<string>('');
  const callbackRef = useRef(onRecordingStateChange);

  useEffect(() => {
    callbackRef.current = onRecordingStateChange;
  }, [onRecordingStateChange]);

  const isSupported = typeof window !== 'undefined' && typeof MediaRecorder !== 'undefined';

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const stopRecording = useCallback(() => {
    clearTimer();
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        // Ignore stop errors
      }
    }
    recorderRef.current = null;
    setIsRecording(false);
    setRecordingSeconds(0);
    callbackRef.current?.(false);
  }, [clearTimer]);

  const startRecording = useCallback(
    (
      videoStream: MediaStream | null,
      audioStream: MediaStream | null,
      sessionId: string
    ): boolean => {
      setRecorderError(null);
      if (!isSupported) {
        setRecorderError('Tu navegador no admite grabación local de vídeo.');
        return false;
      }
      if (!videoStream || videoStream.getVideoTracks().length === 0) {
        setRecorderError('No hay una señal de vídeo activa para grabar.');
        return false;
      }

      const combinedTracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
      if (audioStream) {
        combinedTracks.push(...audioStream.getAudioTracks());
      }
      const composed = new MediaStream(combinedTracks);
      const mimeType = pickSupportedMimeType();

      try {
        const recorder = mimeType
          ? new MediaRecorder(composed, { mimeType })
          : new MediaRecorder(composed);
        chunksRef.current = [];
        sessionIdRef.current = sessionId;

        recorder.ondataavailable = (event: BlobEvent) => {
          if (event.data && event.data.size > 0) {
            chunksRef.current.push(event.data);
          }
        };

        recorder.onstop = () => {
          clearTimer();
          setIsRecording(false);
          setRecordingSeconds(0);
          callbackRef.current?.(false);

          if (chunksRef.current.length > 0) {
            const blob = new Blob(chunksRef.current, { type: mimeType || 'video/webm' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            const safeId = (sessionIdRef.current || 'sesion')
              .toLowerCase()
              .replace(/[^a-z0-9-]/g, '');
            const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
            link.href = url;
            link.download = `ghostdesk-grabacion-${safeId}-${stamp}.webm`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            window.setTimeout(() => URL.revokeObjectURL(url), 2000);
          }
          chunksRef.current = [];
        };

        recorder.start(1000);
        recorderRef.current = recorder;
        setIsRecording(true);
        setRecordingSeconds(0);
        callbackRef.current?.(true);

        const startedAt = Date.now();
        timerRef.current = window.setInterval(() => {
          setRecordingSeconds(Math.floor((Date.now() - startedAt) / 1000));
        }, 1000);

        return true;
      } catch {
        setRecorderError('No se pudo iniciar la grabación en este navegador.');
        return false;
      }
    },
    [clearTimer, isSupported]
  );

  useEffect(() => {
    return () => {
      clearTimer();
      const rec = recorderRef.current;
      if (rec && rec.state !== 'inactive') {
        try {
          rec.stop();
        } catch {
          // Ignore
        }
      }
    };
  }, [clearTimer]);

  return {
    isRecording,
    recordingSeconds,
    isSupported,
    recorderError,
    startRecording,
    stopRecording,
    clearRecorderError: () => setRecorderError(null),
  };
}
