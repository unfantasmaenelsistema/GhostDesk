import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileDown,
  FileText,
  FolderUp,
  Lock,
  MessageSquare,
  NotebookPen,
  PanelRightClose,
  Plus,
  Send,
  Terminal,
  Trash2,
  Upload,
} from 'lucide-react';
import type { ChatMessage, SharedFileItem, SidePanelTab } from '../types/session';
import {
  MAX_FILE_SIZE_BYTES,
  formatChatTranscript,
  formatFileSize,
  formatMessageTime,
} from '../utils/sessionUtils';
import {
  type QuickSnippet,
  addSnippet,
  loadSnippets,
  removeSnippet,
  saveSnippets,
} from '../utils/snippets';

interface SidePanelProps {
  role: 'host' | 'viewer';
  sessionId: string;
  isOpen: boolean;
  onClose: () => void;
  activeTab: SidePanelTab;
  onTabChange: (tab: SidePanelTab) => void;
  messages: ChatMessage[];
  files: SharedFileItem[];
  privateNote: string;
  unreadChatCount: number;
  unreadFilesCount: number;
  isConnected: boolean;
  onSendMessage: (text: string) => boolean;
  onSendFile: (file: File) => Promise<boolean>;
  onChangePrivateNote: (note: string) => void;
}

export function triggerTextDownload(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    try {
      return document.execCommand('copy');
    } finally {
      document.body.removeChild(textarea);
    }
  }
}

export function SidePanel({
  role,
  sessionId,
  isOpen,
  onClose,
  activeTab,
  onTabChange,
  messages,
  files,
  privateNote,
  unreadChatCount,
  unreadFilesCount,
  isConnected,
  onSendMessage,
  onSendFile,
  onChangePrivateNote,
}: SidePanelProps) {
  const [draft, setDraft] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [localFileError, setLocalFileError] = useState<string | null>(null);
  const [snippets, setSnippets] = useState<QuickSnippet[]>(() => loadSnippets());
  const [showSnippets, setShowSnippets] = useState(false);
  const [showNewSnippetForm, setShowNewSnippetForm] = useState(false);
  const [newSnippetLabel, setNewSnippetLabel] = useState('');
  const [newSnippetText, setNewSnippetText] = useState('');
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen && activeTab === 'chat') {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, isOpen, activeTab]);

  if (!isOpen) return null;

  const markCopied = (id: string) => {
    setCopiedId(id);
    setTimeout(() => {
      setCopiedId((prev) => (prev === id ? null : prev));
    }, 1500);
  };

  const handleCopyMessage = async (msg: ChatMessage) => {
    if (await copyText(msg.text)) {
      markCopied(msg.id);
    }
  };

  const handleCopySnippet = async (snippet: QuickSnippet) => {
    if (await copyText(snippet.text)) {
      markCopied(snippet.id);
    }
  };

  const handleAddSnippet = (event: React.FormEvent) => {
    event.preventDefault();
    if (!newSnippetLabel.trim() || !newSnippetText.trim()) return;
    const id = `snip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const next = addSnippet(snippets, newSnippetLabel, newSnippetText, id);
    setSnippets(next);
    saveSnippets(next);
    setNewSnippetLabel('');
    setNewSnippetText('');
    setShowNewSnippetForm(false);
  };

  const handleRemoveSnippet = (id: string) => {
    const next = removeSnippet(snippets, id);
    setSnippets(next);
    saveSnippets(next);
  };

  const handleExportChat = () => {
    if (messages.length === 0) return;
    const content = formatChatTranscript(sessionId, messages, role);
    const safeId = (sessionId || 'sesion').toLowerCase().replace(/[^a-z0-9-]/g, '');
    triggerTextDownload(`ghostdesk-chat-${safeId}.txt`, content);
  };

  const handleExportNotes = () => {
    if (!privateNote.trim()) return;
    const safeId = (sessionId || 'sesion').toLowerCase().replace(/[^a-z0-9-]/g, '');
    const header = `GhostDesk — Notas privadas (${sessionId || 'sesión'})\n${'─'.repeat(42)}\n\n`;
    triggerTextDownload(`ghostdesk-notas-${safeId}.txt`, `${header}${privateNote}`);
  };

  const handleChatSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!draft.trim() || !isConnected) return;
    if (onSendMessage(draft)) {
      setDraft('');
    }
  };

  const processSelectedFiles = async (list: FileList | null) => {
    if (!list || list.length === 0) return;
    setLocalFileError(null);
    const file = list[0];
    if (file.size > MAX_FILE_SIZE_BYTES) {
      setLocalFileError(
        `«${file.name}» pesa ${formatFileSize(file.size)} y supera el máximo de 25 MB.`
      );
      return;
    }
    if (file.size === 0) {
      setLocalFileError('No es posible enviar archivos vacíos.');
      return;
    }
    await onSendFile(file);
  };

  const handleDrop = async (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (!isConnected) return;
    await processSelectedFiles(event.dataTransfer.files);
  };

  return (
    <aside
      aria-label="Panel lateral de sesión"
      className="flex h-full w-full flex-col border-l border-slate-800 bg-slate-900 lg:w-[348px] lg:shrink-0 xl:w-[376px]"
    >
      {/* Tabs header */}
      <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2">
        <div
          role="tablist"
          aria-label="Herramientas de sesión"
          className="flex flex-1 items-center gap-1 rounded-lg bg-slate-950 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'chat'}
            onClick={() => onTabChange('chat')}
            className={`inline-flex flex-1 items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'chat'
                ? 'bg-slate-800 text-slate-50'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Chat</span>
            {unreadChatCount > 0 ? (
              <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-cyan-500 px-1 font-mono text-[10px] font-semibold text-slate-950 tabular-nums">
                {unreadChatCount}
              </span>
            ) : messages.length > 0 ? (
              <span className="font-mono text-[11px] tabular-nums text-slate-400">
                ({messages.length})
              </span>
            ) : null}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'files'}
            onClick={() => onTabChange('files')}
            className={`inline-flex flex-1 items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'files'
                ? 'bg-slate-800 text-slate-50'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <FolderUp className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Archivos</span>
            {unreadFilesCount > 0 ? (
              <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-500 px-1 font-mono text-[10px] font-semibold text-slate-950 tabular-nums">
                {unreadFilesCount}
              </span>
            ) : files.length > 0 ? (
              <span className="font-mono text-[11px] tabular-nums text-slate-400">
                ({files.length})
              </span>
            ) : null}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'notes'}
            onClick={() => onTabChange('notes')}
            className={`inline-flex flex-1 items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'notes'
                ? 'bg-slate-800 text-slate-50'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <NotebookPen className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Notas</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Ocultar panel lateral"
          className="ml-2 rounded-md p-2 text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-100"
        >
          <PanelRightClose className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Chat tab */}
      {activeTab === 'chat' && (
        <div role="tabpanel" className="flex min-h-0 flex-1 flex-col">
          {messages.length > 0 && (
            <div className="flex items-center justify-between border-b border-slate-800/70 px-4 py-2">
              <span className="font-mono text-[11px] tabular-nums text-slate-500">
                {messages.length} {messages.length === 1 ? 'mensaje' : 'mensajes'}
              </span>
              <button
                type="button"
                onClick={handleExportChat}
                className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-cyan-300 whitespace-nowrap"
              >
                <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Exportar .txt</span>
              </button>
            </div>
          )}

          <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
            {messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center px-4 py-10 text-center">
                <MessageSquare className="h-8 w-8 text-slate-700" aria-hidden="true" />
                <p className="mt-3 text-sm font-medium text-slate-300">
                  Aún no hay mensajes
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  {isConnected
                    ? 'Escribe instrucciones, comandos o enlaces para compartirlos al instante con un botón de copiado rápido.'
                    : 'El chat se habilitará cuando ambos navegadores estén conectados.'}
                </p>
              </div>
            ) : (
              messages.map((msg) => {
                const isOwn = msg.sender === role;
                const senderLabel = isOwn
                  ? 'Tú'
                  : msg.sender === 'host'
                    ? 'Persona guiada'
                    : 'Técnico';
                const isCopied = copiedId === msg.id;

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isOwn ? 'items-end' : 'items-start'}`}
                  >
                    <div className="mb-1 flex items-center gap-2 text-xs text-slate-500">
                      <span>{senderLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {formatMessageTime(msg.timestamp)}
                      </span>
                    </div>
                    <div
                      className={`group max-w-[92%] rounded-lg border px-3 py-2 text-sm leading-relaxed ${
                        isOwn
                          ? 'border-cyan-500/30 bg-cyan-950/40 text-slate-100'
                          : 'border-slate-800 bg-slate-950/90 text-slate-200'
                      }`}
                    >
                      <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                      <div className="mt-1.5 flex justify-end">
                        <button
                          type="button"
                          onClick={() => handleCopyMessage(msg)}
                          aria-label={`Copiar mensaje: ${msg.text.slice(0, 30)}`}
                          className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                            isCopied
                              ? 'text-emerald-400'
                              : 'text-slate-400 hover:bg-slate-800 hover:text-slate-100'
                          }`}
                        >
                          {isCopied ? (
                            <>
                              <Check className="h-3 w-3" aria-hidden="true" />
                              <span>Copiado</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" aria-hidden="true" />
                              <span>Copiar</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Collapsible quick command snippets drawer */}
          <div className="border-t border-slate-800/80 bg-slate-950/40">
            <div className="flex items-center justify-between px-3 py-1.5">
              <button
                type="button"
                onClick={() => setShowSnippets((prev) => !prev)}
                aria-expanded={showSnippets}
                className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-300 hover:text-cyan-300 whitespace-nowrap"
              >
                <Terminal className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                <span>Comandos ({snippets.length})</span>
                {showSnippets ? (
                  <ChevronDown className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                ) : (
                  <ChevronUp className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                )}
              </button>
              {showSnippets && (
                <button
                  type="button"
                  onClick={() => setShowNewSnippetForm((prev) => !prev)}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-cyan-300 hover:bg-slate-800 whitespace-nowrap"
                >
                  <Plus className="h-3 w-3" aria-hidden="true" />
                  <span>{showNewSnippetForm ? 'Cancelar' : 'Nuevo'}</span>
                </button>
              )}
            </div>

            {showSnippets && (
              <div className="max-h-52 space-y-2 overflow-y-auto px-3 pb-3 pt-1">
                {showNewSnippetForm && (
                  <form
                    onSubmit={handleAddSnippet}
                    className="space-y-1.5 rounded-lg border border-slate-700 bg-slate-950 p-2"
                  >
                    <input
                      type="text"
                      value={newSnippetLabel}
                      onChange={(e) => setNewSnippetLabel(e.target.value)}
                      maxLength={32}
                      placeholder="Etiqueta (ej. Ver IP)"
                      className="w-full rounded border border-slate-800 bg-slate-900 px-2 py-1 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={newSnippetText}
                      onChange={(e) => setNewSnippetText(e.target.value)}
                      placeholder="Comando o instrucción..."
                      className="w-full rounded border border-slate-800 bg-slate-900 px-2 py-1 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={!newSnippetLabel.trim() || !newSnippetText.trim()}
                      className="w-full rounded bg-cyan-500 py-1 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-40"
                    >
                      Guardar comando
                    </button>
                  </form>
                )}

                {snippets.length === 0 ? (
                  <p className="py-2 text-center text-[11px] text-slate-500">
                    Sin comandos guardados. Pulsa «Nuevo» para añadir uno.
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {snippets.map((snippet) => (
                      <li
                        key={snippet.id}
                        className="rounded-lg border border-slate-800 bg-slate-950/90 p-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[11px] font-semibold text-slate-200">
                              {snippet.label}
                            </p>
                            <p className="mt-0.5 truncate font-mono text-[11px] text-slate-400" title={snippet.text}>
                              {snippet.text}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveSnippet(snippet.id)}
                            aria-label={`Eliminar comando ${snippet.label}`}
                            className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-rose-400"
                          >
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </div>
                        <div className="mt-1.5 flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSendMessage(snippet.text)}
                            disabled={!isConnected}
                            className="inline-flex flex-1 items-center justify-center gap-1 rounded bg-slate-800 px-2 py-1 text-[11px] font-medium text-cyan-300 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
                          >
                            <Send className="h-3 w-3" aria-hidden="true" />
                            <span>Enviar</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCopySnippet(snippet)}
                            className="inline-flex items-center justify-center gap-1 rounded border border-slate-800 px-2 py-1 text-[11px] font-medium text-slate-300 hover:bg-slate-800 whitespace-nowrap"
                          >
                            {copiedId === snippet.id ? (
                              <>
                                <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                                <span>Copiado</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" aria-hidden="true" />
                                <span>Copiar</span>
                              </>
                            )}
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          <form
            onSubmit={handleChatSubmit}
            className="border-t border-slate-800 bg-slate-950/50 p-3"
          >
            <div className="flex items-end gap-2">
              <label htmlFor="chat-message-input" className="sr-only">
                Escribir mensaje de chat
              </label>
              <textarea
                id="chat-message-input"
                rows={2}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleChatSubmit(e);
                  }
                }}
                disabled={!isConnected}
                placeholder={
                  isConnected
                    ? 'Escribe un mensaje, enlace o comando...'
                    : 'Esperando conexión P2P...'
                }
                className="max-h-28 min-h-[44px] flex-1 resize-none rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={!isConnected || !draft.trim()}
                aria-label="Enviar mensaje"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-cyan-500 text-slate-950 transition-colors hover:bg-cyan-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Files tab */}
      {activeTab === 'files' && (
        <div role="tabpanel" className="flex min-h-0 flex-1 flex-col">
          <div className="p-4">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                if (isConnected) setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`rounded-lg border border-dashed p-5 text-center transition-colors ${
                !isConnected
                  ? 'border-slate-800 bg-slate-950/30 opacity-60'
                  : isDragging
                    ? 'border-cyan-400 bg-cyan-950/30'
                    : 'border-slate-700 bg-slate-950/50 hover:border-slate-600'
              }`}
            >
              <Upload
                className={`mx-auto h-6 w-6 ${
                  isDragging ? 'text-cyan-400' : 'text-slate-400'
                }`}
                aria-hidden="true"
              />
              <p className="mt-2.5 text-sm font-medium text-slate-200">
                Arrastra un archivo aquí
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Transferencia directa P2P · Máximo 25 MB
              </p>
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                onChange={async (e) => {
                  await processSelectedFiles(e.target.files);
                  e.target.value = '';
                }}
                disabled={!isConnected}
              />
              <button
                type="button"
                disabled={!isConnected}
                onClick={() => fileInputRef.current?.click()}
                className="mt-4 inline-flex items-center justify-center rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-medium text-slate-100 transition-colors hover:border-cyan-500/60 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
              >
                Seleccionar archivo
              </button>
            </div>

            {localFileError && (
              <p
                role="alert"
                className="mt-3 rounded-lg border border-rose-500/40 bg-rose-950/50 px-3 py-2 text-xs text-rose-200"
              >
                {localFileError}
              </p>
            )}
          </div>

          <div className="flex-1 overflow-y-auto border-t border-slate-800/80 px-4 py-3">
            {files.length === 0 ? (
              <div className="py-8 text-center">
                <FileText className="mx-auto h-7 w-7 text-slate-700" aria-hidden="true" />
                <p className="mt-2 text-xs text-slate-500">
                  Los archivos enviados y recibidos aparecerán aquí.
                </p>
              </div>
            ) : (
              <ul className="space-y-2.5">
                {files.map((item) => (
                  <li
                    key={item.id}
                    className="rounded-lg border border-slate-800 bg-slate-950/70 p-3"
                  >
                    <div className="flex items-start gap-2.5">
                      <FileText
                        className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400"
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-slate-100" title={item.name}>
                          {item.name}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-400">
                          <span className="font-mono tabular-nums">
                            {formatFileSize(item.size)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {item.direction === 'sent' ? 'Enviado' : 'Recibido'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {formatMessageTime(item.timestamp)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {item.status === 'transferring' && (
                      <div className="mt-2.5">
                        <div className="flex items-center justify-between text-[11px] text-slate-400">
                          <span>
                            {item.direction === 'sent' ? 'Enviando...' : 'Recibiendo...'}
                          </span>
                          <span className="font-mono tabular-nums">{item.progress}%</span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                          <div
                            className="h-full rounded-full bg-cyan-500 transition-all duration-150"
                            style={{ width: `${item.progress}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {item.status === 'error' && (
                      <p className="mt-2 text-xs text-rose-400">
                        {item.errorMessage || 'No se pudo completar la transferencia.'}
                      </p>
                    )}

                    {item.status === 'completed' && item.blobUrl && (
                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-emerald-400">
                          Listo
                        </span>
                        <a
                          href={item.blobUrl}
                          download={item.name}
                          className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-100 transition-colors hover:border-emerald-500/60 hover:text-emerald-300 whitespace-nowrap"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Descargar</span>
                        </a>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* Private local-only Notes tab */}
      {activeTab === 'notes' && (
        <div role="tabpanel" className="flex min-h-0 flex-1 flex-col p-4">
          <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs text-slate-400">
            <Lock className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
            <span>Privadas — solo se guardan en este navegador</span>
          </div>

          <label htmlFor="private-session-notes" className="sr-only">
            Notas privadas de la sesión
          </label>
          <textarea
            id="private-session-notes"
            value={privateNote}
            onChange={(e) => onChangePrivateNote(e.target.value)}
            placeholder="Apunta diagnósticos, pasos pendientes o detalles de esta sesión. La otra persona nunca verá estas notas."
            className="mt-3 min-h-[220px] flex-1 resize-none rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
          />

          <div className="mt-3 flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] tabular-nums text-slate-500">
              {privateNote.length > 0 ? 'Guardado automático' : 'Sin notas aún'}
            </span>
            <button
              type="button"
              onClick={handleExportNotes}
              disabled={!privateNote.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-cyan-500/50 hover:text-cyan-300 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
            >
              <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Descargar .txt</span>
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}
