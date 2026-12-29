import type { CustomTurnConfig } from '../types/session';

export const DEFAULT_STUN_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

export const TURN_STORAGE_KEY = 'ghostdesk_network_settings_v1';

export const EMPTY_TURN_CONFIG: CustomTurnConfig = {
  enabled: false,
  url: '',
  username: '',
  credential: '',
};

const VALID_ICE_SCHEME_REGEX = /^(turns?|stuns?):[^\s]+$/i;

export function validateTurnUrl(rawUrl: string): { valid: boolean; error?: string; normalized: string } {
  const normalized = rawUrl.trim();
  if (!normalized) {
    return {
      valid: false,
      normalized,
      error: 'Introduce la URL del servidor TURN (ejemplo: turn:servidor.com:3478).',
    };
  }
  if (!VALID_ICE_SCHEME_REGEX.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'La URL debe empezar por turn:, turns:, stun: o stuns: y no contener espacios.',
    };
  }
  return { valid: true, normalized };
}

export function validateCustomTurnConfig(config: CustomTurnConfig): {
  valid: boolean;
  error?: string;
  normalized: CustomTurnConfig;
} {
  const normalized: CustomTurnConfig = {
    enabled: Boolean(config.enabled),
    url: config.url.trim(),
    username: config.username.trim(),
    credential: config.credential,
  };

  if (!normalized.enabled) {
    return { valid: true, normalized };
  }

  const urlCheck = validateTurnUrl(normalized.url);
  if (!urlCheck.valid) {
    return { valid: false, error: urlCheck.error, normalized };
  }

  if (normalized.url.toLowerCase().startsWith('turn') && !normalized.username) {
    return {
      valid: false,
      normalized,
      error: 'Para servidores TURN debes indicar un nombre de usuario.',
    };
  }

  if (normalized.url.toLowerCase().startsWith('turn') && !normalized.credential.trim()) {
    return {
      valid: false,
      normalized,
      error: 'Para servidores TURN debes indicar una credencial o contraseña.',
    };
  }

  return { valid: true, normalized };
}

export function buildIceServers(customTurn: CustomTurnConfig): RTCIceServer[] {
  const servers: RTCIceServer[] = DEFAULT_STUN_SERVERS.map((server) => ({ ...server }));

  if (customTurn.enabled) {
    const check = validateCustomTurnConfig(customTurn);
    if (check.valid) {
      const iceEntry: RTCIceServer = { urls: check.normalized.url };
      if (check.normalized.username) {
        iceEntry.username = check.normalized.username;
      }
      if (check.normalized.credential) {
        iceEntry.credential = check.normalized.credential;
      }
      servers.push(iceEntry);
    }
  }

  return servers;
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function loadTurnConfig(storage: StorageLike | null = getDefaultStorage()): CustomTurnConfig {
  if (!storage) return { ...EMPTY_TURN_CONFIG };
  try {
    const raw = storage.getItem(TURN_STORAGE_KEY);
    if (!raw) return { ...EMPTY_TURN_CONFIG };
    const parsed = JSON.parse(raw) as Partial<CustomTurnConfig>;
    return {
      enabled: Boolean(parsed.enabled),
      url: typeof parsed.url === 'string' ? parsed.url : '',
      username: typeof parsed.username === 'string' ? parsed.username : '',
      credential: typeof parsed.credential === 'string' ? parsed.credential : '',
    };
  } catch {
    return { ...EMPTY_TURN_CONFIG };
  }
}

export function saveTurnConfig(
  config: CustomTurnConfig,
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage) return;
  try {
    storage.setItem(TURN_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearTurnConfig(storage: StorageLike | null = getDefaultStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(TURN_STORAGE_KEY);
  } catch {
    // Ignore storage errors gracefully
  }
}
