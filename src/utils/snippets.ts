export interface QuickSnippet {
  id: string;
  label: string;
  text: string;
}

export const SNIPPETS_STORAGE_KEY = 'ghostdesk_snippets_v1';

export const DEFAULT_SNIPPETS: QuickSnippet[] = [
  {
    id: 'snip-ipconfig',
    label: 'IP Windows',
    text: 'ipconfig /all',
  },
  {
    id: 'snip-ping',
    label: 'Probar red',
    text: 'ping 8.8.8.8',
  },
  {
    id: 'snip-flushdns',
    label: 'Limpiar DNS',
    text: 'ipconfig /flushdns',
  },
  {
    id: 'snip-restart',
    label: 'Reiniciar app',
    text: 'Cierra completamente el programa, vuelve a abrirlo y dime qué aparece.',
  },
];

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

export function loadSnippets(storage: StorageLike | null = getStorage()): QuickSnippet[] {
  if (!storage) return [...DEFAULT_SNIPPETS];
  try {
    const raw = storage.getItem(SNIPPETS_STORAGE_KEY);
    if (!raw) return [...DEFAULT_SNIPPETS];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...DEFAULT_SNIPPETS];
    return parsed.filter(
      (item): item is QuickSnippet =>
        item &&
        typeof item.id === 'string' &&
        typeof item.label === 'string' &&
        typeof item.text === 'string'
    );
  } catch {
    return [...DEFAULT_SNIPPETS];
  }
}

export function saveSnippets(
  snippets: QuickSnippet[],
  storage: StorageLike | null = getStorage()
): void {
  if (!storage) return;
  try {
    storage.setItem(SNIPPETS_STORAGE_KEY, JSON.stringify(snippets));
  } catch {
    // Ignore quota errors
  }
}

export function addSnippet(
  list: QuickSnippet[],
  label: string,
  text: string,
  id: string
): QuickSnippet[] {
  const cleanLabel = label.trim().slice(0, 32);
  const cleanText = text.trim();
  if (!cleanLabel || !cleanText) return list;
  return [{ id, label: cleanLabel, text: cleanText }, ...list];
}

export function removeSnippet(list: QuickSnippet[], id: string): QuickSnippet[] {
  return list.filter((item) => item.id !== id);
}
