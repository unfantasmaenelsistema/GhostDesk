import { ArrowRight, History, Monitor, MonitorUp, ShieldCheck } from 'lucide-react';

interface HomeViewProps {
  onSelectHost: () => void;
  onSelectViewer: () => void;
  hasCustomTurn: boolean;
  historyCount: number;
  onOpenNetworkSettings: () => void;
  onOpenHistory: () => void;
}

export function HomeView({
  onSelectHost,
  onSelectViewer,
  hasCustomTurn,
  historyCount,
  onOpenNetworkSettings,
  onOpenHistory,
}: HomeViewProps) {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-6 py-8 sm:py-12 lg:py-16">
      <div className="max-w-2xl">
        <h1
          className="text-[28px] font-semibold leading-[1.18] tracking-[-0.01em] text-slate-50 sm:text-5xl sm:leading-[1.14]"
          style={{ textWrap: 'balance' }}
        >
          Soporte remoto guiado directo entre navegadores
        </h1>
        <p className="mt-4 text-sm leading-relaxed text-slate-400 sm:text-lg">
          Comparte tu pantalla al instante con un código corto o guía a otra persona en tiempo real mediante voz, chat y envío directo de archivos P2P. Sin instalar nada: la pantalla, la voz y los archivos viajan cifrados de un navegador a otro.
        </p>
      </div>

      <div className="mt-7 grid grid-cols-1 gap-4 sm:mt-10 sm:gap-5 md:grid-cols-2">
        <button
          type="button"
          onClick={onSelectHost}
          className="group flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-900 p-7 text-left transition-colors hover:border-cyan-500/60 hover:bg-slate-900/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
        >
          <div>
            <div className="flex h-12 w-12 items-center justify-center rounded-lg border border-cyan-500/25 bg-cyan-500/10 text-cyan-400">
              <MonitorUp className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="mt-6 text-xl font-semibold text-slate-50">
              Compartir mi pantalla
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-400">
              Para la persona que necesita ayuda. Genera un código de sesión fácil de dictar, comparte tu pantalla y activa el micrófono si lo deseas.
            </p>
          </div>
          <div className="mt-8 inline-flex items-center gap-2 text-sm font-semibold text-cyan-400 transition-transform group-hover:translate-x-0.5">
            <span>Generar código de sesión</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </div>
        </button>

        <button
          type="button"
          onClick={onSelectViewer}
          className="group flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-900 p-7 text-left transition-colors hover:border-emerald-500/60 hover:bg-slate-900/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
        >
          <div>
            <div className="flex h-12 w-12 items-center justify-center rounded-lg border border-emerald-500/25 bg-emerald-500/10 text-emerald-400">
              <Monitor className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="mt-6 text-xl font-semibold text-slate-50">
              Ver pantalla remota
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-400">
              Para el técnico o guía. Introduce el código dictado para ver la pantalla remota en vivo, hablar por voz, enviar comandos y compartir archivos.
            </p>
          </div>
          <div className="mt-8 inline-flex items-center gap-2 text-sm font-semibold text-emerald-400 transition-transform group-hover:translate-x-0.5">
            <span>Conectar con un código</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </div>
        </button>
      </div>

      <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-slate-800/80 pt-6 text-xs text-slate-500">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="inline-flex items-center gap-1.5 text-slate-400">
            <ShieldCheck className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            Conexión cifrada WebRTC P2P
          </span>
          <span aria-hidden="true">·</span>
          <span>Audio opcional</span>
          <span aria-hidden="true">·</span>
          <span>Archivos hasta 25 MB</span>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={onOpenHistory}
            className="inline-flex items-center gap-1.5 text-slate-400 underline-offset-4 transition-colors hover:text-cyan-400 hover:underline whitespace-nowrap"
          >
            <History className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Historial{historyCount > 0 ? ` (${historyCount})` : ''}</span>
          </button>

          <button
            type="button"
            onClick={onOpenNetworkSettings}
            className="text-slate-400 underline-offset-4 transition-colors hover:text-cyan-400 hover:underline whitespace-nowrap"
          >
            {hasCustomTurn ? 'TURN personalizado activo' : 'Configurar servidor TURN opcional'}
          </button>
        </div>
      </div>
    </main>
  );
}
