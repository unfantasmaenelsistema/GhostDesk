import { useEffect } from 'react';
import { Keyboard, X } from 'lucide-react';

interface ShortcutsModalProps {
  isOpen: boolean;
  role: 'host' | 'viewer';
  onClose: () => void;
}

export function ShortcutsModal({ isOpen, role, onClose }: ShortcutsModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const shortcuts =
    role === 'host'
      ? [
          { key: 'M', action: 'Silenciar o activar micrófono' },
          { key: 'P', action: 'Pausar o reanudar pantalla por privacidad' },
          { key: 'Esc', action: 'Cerrar ventanas modales' },
        ]
      : [
          { key: 'M', action: 'Silenciar o activar micrófono' },
          { key: 'F', action: 'Entrar o salir de pantalla completa' },
          { key: 'L', action: 'Activar o desactivar puntero láser' },
          { key: 'D', action: 'Activar o desactivar dibujo temporal' },
          { key: 'R', action: 'Restablecer zoom al 100 %' },
          { key: 'Esc', action: 'Volver al modo cursor normal' },
        ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-sm rounded-xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Keyboard className="h-5 w-5 text-cyan-400" aria-hidden="true" />
            <h2 id="shortcuts-modal-title" className="text-base font-semibold text-slate-100">
              Atajos de teclado
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar atajos"
            className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <ul className="mt-4 divide-y divide-slate-800/80">
          {shortcuts.map((item) => (
            <li key={item.key} className="flex items-center justify-between gap-4 py-2.5 text-sm">
              <span className="text-slate-300">{item.action}</span>
              <kbd className="rounded-md border border-slate-700 bg-slate-950 px-2 py-0.5 font-mono text-xs font-semibold text-cyan-300">
                {item.key}
              </kbd>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
