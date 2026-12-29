export const SOUND_STORAGE_KEY = 'ghostdesk_sound_enabled_v1';
export const VIEWER_NAME_STORAGE_KEY = 'ghostdesk_viewer_name_v1';

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function getStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function loadSoundEnabled(): boolean {
  const storage = getStorage();
  if (!storage) return true;
  try {
    const val = storage.getItem(SOUND_STORAGE_KEY);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

export function saveSoundEnabled(enabled: boolean): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(SOUND_STORAGE_KEY, String(enabled));
  } catch {
    // Ignore storage errors
  }
}

export function loadViewerName(): string {
  const storage = getStorage();
  if (!storage) return '';
  try {
    return storage.getItem(VIEWER_NAME_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function saveViewerName(name: string): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(VIEWER_NAME_STORAGE_KEY, name.trim());
  } catch {
    // Ignore storage errors
  }
}

export type SoundCue = 'join-request' | 'connected' | 'message' | 'file';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new AudioCtx();
    } catch {
      return null;
    }
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {
      // Autoplay policies may block audio until user interacts
    });
  }
  return sharedAudioCtx;
}

function scheduleTone(
  ctx: AudioContext,
  frequency: number,
  startOffset: number,
  duration: number,
  gainLevel: number
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(frequency, ctx.currentTime + startOffset);
  gain.gain.setValueAtTime(0.0001, ctx.currentTime + startOffset);
  gain.gain.exponentialRampToValueAtTime(gainLevel, ctx.currentTime + startOffset + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + startOffset + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(ctx.currentTime + startOffset);
  osc.stop(ctx.currentTime + startOffset + duration + 0.02);
}

/**
 * Plays a gentle, zero-dependency Web Audio notification chime.
 */
export function playSoundCue(cue: SoundCue, enabled: boolean): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    switch (cue) {
      case 'join-request':
        scheduleTone(ctx, 523.25, 0, 0.16, 0.08);
        scheduleTone(ctx, 659.25, 0.14, 0.22, 0.09);
        break;
      case 'connected':
        scheduleTone(ctx, 440, 0, 0.12, 0.06);
        scheduleTone(ctx, 659.25, 0.1, 0.2, 0.07);
        break;
      case 'message':
        scheduleTone(ctx, 587.33, 0, 0.12, 0.05);
        break;
      case 'file':
        scheduleTone(ctx, 523.25, 0, 0.11, 0.06);
        scheduleTone(ctx, 783.99, 0.1, 0.18, 0.06);
        break;
    }
  } catch {
    // Ignore Web Audio failures gracefully
  }
}
