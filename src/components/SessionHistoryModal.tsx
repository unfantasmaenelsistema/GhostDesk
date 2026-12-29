import { useEffect } from 'react';
import { Clock, History, Trash2, X } from 'lucide-react';
import type { SessionHistoryEntry } from '../types/session';
import { formatDuration } from '../utils/sessionUtils';
import { formatHistoryDate } from '../utils/sessionHistory';

interface SessionHistoryModalProps {
  isOpen: boolean;
  entries: SessionHistoryEntry[];
  onClose: () => void;
  onRemoveEntry: (id: string) => void;
  onClearAll: () => void;
}

export function SessionHistoryModal({
  isOpen,
  entries,
  onClose,
  onRemoveEntry,
  onClearAll,
}: SessionHistoryModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="history-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[85vh] w-full max-w-xl flex-col rounded-xl border border-slate-800 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <History className="h-5 w-5 text-cyan-400" aria-hidden="true" />
            <h2 id="history-modal-title" className="text-base font-semibold text-slate-100">
              Historial local de sesiones
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar historial"
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4">
          {entries.length === 0 ? (
            <div className="py-10 text-center">
              <Clock className="mx-auto h-8 w-8 text-slate-700" aria-hidden="true" />
              <p className="mt-3 text-sm font-medium text-slate-300">
                Aún no hay sesiones registradas
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Al finalizar una sesión se guardará aquí solo en tu navegador (fecha, código, duración y notas privadas).
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-800/80">
              {entries.map((entry) => (
                <li key={entry.id} className="py-3.5 first:pt-0 last:pb-0">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 text-sm">
                        <span className="font-mono font-semibold text-cyan-400 tabular-nums">
                          {entry.sessionId}
                        </span>
                        <span aria-hidden="true" className="text-slate-600">
                          ·
                        </span>
                        <span className="text-slate-200">
                          {entry.role === 'host' ? 'Compartiste pantalla' : 'Soporte remoto'}
                        </span>
                        {entry.peerName && (
                          <>
                            <span aria-hidden="true" className="text-slate-600">
                              ·
                            </span>
                            <span className="text-slate-400">{entry.peerName}</span>
                          </>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 font-mono tabular-nums">
                        <span>{formatHistoryDate(entry.endedAt)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatDuration(entry.durationSec)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{entry.messageCount} msgs</span>
                        <span aria-hidden="true">·</span>
                        <span>{entry.fileCount} arch</span>
                      </div>
                      {entry.notes && (
                        <p className="mt-2 rounded-md border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs text-slate-300 whitespace-pre-wrap">
                          {entry.notes}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveEntry(entry.id)}
                      aria-label={`Eliminar sesión ${entry.sessionId}`}
                      className="rounded-md p-1.5 text-slate-500 hover:bg-slate-800 hover:text-rose-400"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-800 px-6 py-3.5">
          <button
            type="button"
            onClick={onClearAll}
            disabled={entries.length === 0}
            className="text-xs font-medium text-slate-400 hover:text-rose-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Vaciar historial
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-700"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
