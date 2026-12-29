import type { SessionHistoryEntry } from '../types/session';

export const HISTORY_STORAGE_KEY = 'ghostdesk_history_v1';
export const NOTES_PREFIX = 'ghostdesk_notes_';
export const MAX_HISTORY_ENTRIES = 30;

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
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

export function loadSessionHistory(
  storage: StorageLike | null = getStorage()
): SessionHistoryEntry[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is SessionHistoryEntry =>
          item &&
          typeof item.id === 'string' &&
          typeof item.sessionId === 'string' &&
          typeof item.endedAt === 'number'
      )
      .slice(0, MAX_HISTORY_ENTRIES);
  } catch {
    return [];
  }
}

export function appendSessionHistory(
  existing: SessionHistoryEntry[],
  entry: SessionHistoryEntry
): SessionHistoryEntry[] {
  const deduped = existing.filter((item) => item.id !== entry.id);
  return [entry, ...deduped].slice(0, MAX_HISTORY_ENTRIES);
}

export function saveSessionHistory(
  entries: SessionHistoryEntry[],
  storage: StorageLike | null = getStorage()
): void {
  if (!storage) return;
  try {
    storage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(entries.slice(0, MAX_HISTORY_ENTRIES)));
  } catch {
    // Ignore storage errors
  }
}

export function removeSessionHistoryEntry(
  entries: SessionHistoryEntry[],
  id: string
): SessionHistoryEntry[] {
  return entries.filter((item) => item.id !== id);
}

export function clearSessionHistory(storage: StorageLike | null = getStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(HISTORY_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function loadPrivateNote(
  sessionId: string,
  storage: StorageLike | null = getStorage()
): string {
  if (!storage || !sessionId) return '';
  try {
    return storage.getItem(`${NOTES_PREFIX}${sessionId}`) || '';
  } catch {
    return '';
  }
}

export function savePrivateNote(
  sessionId: string,
  note: string,
  storage: StorageLike | null = getStorage()
): void {
  if (!storage || !sessionId) return;
  try {
    if (!note) {
      storage.removeItem(`${NOTES_PREFIX}${sessionId}`);
    } else {
      storage.setItem(`${NOTES_PREFIX}${sessionId}`, note);
    }
  } catch {
    // Ignore storage errors
  }
}

export function formatHistoryDate(timestamp: number): string {
  try {
    return new Date(timestamp).toLocaleString('es-ES', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}
