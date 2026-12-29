import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Check, Copy, QrCode, X } from 'lucide-react';

interface QRInviteModalProps {
  isOpen: boolean;
  sessionId: string;
  inviteUrl: string;
  onClose: () => void;
}

export function QRInviteModal({ isOpen, sessionId, inviteUrl, onClose }: QRInviteModalProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      const input = document.createElement('input');
      input.value = inviteUrl;
      input.style.position = 'fixed';
      input.style.opacity = '0';
      document.body.appendChild(input);
      input.select();
      try {
        document.execCommand('copy');
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      } finally {
        document.body.removeChild(input);
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-sm rounded-xl border border-slate-800 bg-slate-900 p-6 text-center shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-slate-100">
            <QrCode className="h-5 w-5 text-cyan-400" aria-hidden="true" />
            <h2 id="qr-modal-title" className="text-base font-semibold">
              Invitación por QR
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar código QR"
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <p className="mt-2 text-xs text-slate-400">
          Escanea este código desde otro dispositivo para abrir GhostDesk con la sesión ya rellenada.
        </p>

        <div className="mx-auto mt-5 inline-flex rounded-xl bg-white p-4 shadow-inner">
          <QRCodeSVG
            value={inviteUrl}
            size={200}
            level="M"
            bgColor="#ffffff"
            fgColor="#020617"
          />
        </div>

        <p className="mt-4 font-mono text-2xl font-semibold tracking-wider text-cyan-400 tabular-nums">
          {sessionId}
        </p>
        <p className="mt-1 truncate font-mono text-[11px] text-slate-500" title={inviteUrl}>
          {inviteUrl}
        </p>

        <button
          type="button"
          onClick={handleCopy}
          className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-cyan-400"
        >
          {copied ? (
            <>
              <Check className="h-4 w-4" aria-hidden="true" />
              <span>Enlace copiado</span>
            </>
          ) : (
            <>
              <Copy className="h-4 w-4" aria-hidden="true" />
              <span>Copiar enlace</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
