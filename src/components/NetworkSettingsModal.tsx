import { useEffect, useState } from 'react';
import { Check, Network, RotateCcw, X } from 'lucide-react';
import type { CustomTurnConfig } from '../types/session';
import {
  DEFAULT_STUN_SERVERS,
  EMPTY_TURN_CONFIG,
  validateCustomTurnConfig,
} from '../utils/networkConfig';

interface NetworkSettingsModalProps {
  isOpen: boolean;
  config: CustomTurnConfig;
  onClose: () => void;
  onSave: (nextConfig: CustomTurnConfig) => void;
  onClear: () => void;
}

export function NetworkSettingsModal({
  isOpen,
  config,
  onClose,
  onSave,
  onClear,
}: NetworkSettingsModalProps) {
  const [enabled, setEnabled] = useState(config.enabled);
  const [url, setUrl] = useState(config.url);
  const [username, setUsername] = useState(config.username);
  const [credential, setCredential] = useState(config.credential);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<'saved' | 'reset' | null>(null);

  useEffect(() => {
    if (isOpen) {
      setEnabled(config.enabled);
      setUrl(config.url);
      setUsername(config.username);
      setCredential(config.credential);
      setValidationError(null);
      setSavedNotice(null);
    }
  }, [isOpen, config]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const check = validateCustomTurnConfig({ enabled, url, username, credential });
    if (!check.valid) {
      setValidationError(check.error || 'Revisa los datos del servidor TURN.');
      return;
    }
    setValidationError(null);
    onSave(check.normalized);
    setSavedNotice('saved');
    setTimeout(() => {
      onClose();
    }, 350);
  };

  const handleReset = () => {
    setEnabled(false);
    setUrl('');
    setUsername('');
    setCredential('');
    setValidationError(null);
    onClear();
    setSavedNotice('reset');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="network-settings-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-800 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Network className="h-5 w-5 text-cyan-400" aria-hidden="true" />
            <h2 id="network-settings-title" className="text-base font-semibold text-slate-100">
              Ajustes de Red (ICE / TURN)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ajustes de red"
            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 px-6 py-5">
          <div>
            <p className="text-xs font-medium text-slate-400">
              Servidores STUN públicos activos por defecto
            </p>
            <ul className="mt-2 space-y-1.5 text-xs font-mono tabular-nums text-slate-300">
              {DEFAULT_STUN_SERVERS.map((server) => (
                <li
                  key={String(server.urls)}
                  className="rounded-md border border-slate-800 bg-slate-950/70 px-3 py-2"
                >
                  {String(server.urls)}
                </li>
              ))}
            </ul>
          </div>

          <div className="border-t border-slate-800 pt-5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p
                  id="turn-enabled-label"
                  className="block text-sm font-medium text-slate-100"
                >
                  Servidor TURN personalizado (opcional)
                </p>
                <p className="mt-0.5 text-xs text-slate-400">
                  Útil en redes corporativas o firewalls estrictos. Se guarda solo en este navegador.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={enabled}
                aria-labelledby="turn-enabled-label"
                onClick={() => {
                  setEnabled((prev) => !prev);
                  setValidationError(null);
                  setSavedNotice(null);
                }}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 ${
                  enabled
                    ? 'border-cyan-500 bg-cyan-500'
                    : 'border-slate-700 bg-slate-800'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`inline-block h-4 w-4 transform rounded-full bg-slate-50 shadow transition-transform ${
                    enabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className={`mt-4 space-y-3.5 ${enabled ? 'opacity-100' : 'opacity-60'}`}>
              <div>
                <label
                  htmlFor="turn-url"
                  className="mb-1.5 block text-xs font-medium text-slate-300"
                >
                  URL del servidor TURN
                </label>
                <input
                  id="turn-url"
                  type="text"
                  value={url}
                  onChange={(e) => {
                    setUrl(e.target.value);
                    setValidationError(null);
                    setSavedNotice(null);
                  }}
                  disabled={!enabled}
                  placeholder="turn:relay.tu-dominio.com:3478"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-slate-100 placeholder:text-slate-600 focus:border-cyan-500 focus:outline-none disabled:cursor-not-allowed"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="turn-username"
                    className="mb-1.5 block text-xs font-medium text-slate-300"
                  >
                    Usuario
                  </label>
                  <input
                    id="turn-username"
                    type="text"
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value);
                      setValidationError(null);
                      setSavedNotice(null);
                    }}
                    disabled={!enabled}
                    placeholder="usuario-turn"
                    autoComplete="off"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-cyan-500 focus:outline-none disabled:cursor-not-allowed"
                  />
                </div>
                <div>
                  <label
                    htmlFor="turn-credential"
                    className="mb-1.5 block text-xs font-medium text-slate-300"
                  >
                    Credencial
                  </label>
                  <input
                    id="turn-credential"
                    type="text"
                    spellCheck={false}
                    style={{ WebkitTextSecurity: 'disc' } as React.CSSProperties}
                    value={credential}
                    onChange={(e) => {
                      setCredential(e.target.value);
                      setValidationError(null);
                      setSavedNotice(null);
                    }}
                    disabled={!enabled}
                    placeholder="••••••••"
                    autoComplete="off"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-cyan-500 focus:outline-none disabled:cursor-not-allowed"
                  />
                </div>
              </div>
            </div>
          </div>

          {validationError && (
            <p
              role="alert"
              className="rounded-lg border border-rose-500/40 bg-rose-950/50 px-3 py-2 text-xs text-rose-200"
            >
              {validationError}
            </p>
          )}

          {savedNotice && (
            <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-400">
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              {savedNotice === 'reset'
                ? 'Se restauraron los servidores STUN por defecto.'
                : 'Configuración guardada en este navegador.'}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-4">
            <button
              type="button"
              onClick={handleReset}
              disabled={!config.enabled && !url && !username && !credential}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-200 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Restaurar por defecto
            </button>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white whitespace-nowrap"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="rounded-lg bg-cyan-500 px-4 py-2 text-sm font-semibold text-slate-950 transition-colors hover:bg-cyan-400 whitespace-nowrap"
              >
                Guardar ajustes
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

export { EMPTY_TURN_CONFIG };
