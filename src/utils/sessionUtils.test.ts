import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_FILE_SIZE_BYTES,
  appendChatMessage,
  buildInviteUrl,
  calculateTransferProgress,
  extractInviteIdFromSearch,
  formatChatTranscript,
  formatDuration,
  formatFileSize,
  generateSessionId,
  isValidSessionId,
  mapMediaErrorToSpanish,
  mapPeerErrorToSpanish,
  normalizeSessionId,
  toPeerBrokerId,
  validateFileSize,
} from './sessionUtils';

test('generateSessionId produces SOP-XXXX format within bounds', () => {
  assert.equal(generateSessionId(() => 0), 'SOP-100000');
  assert.equal(generateSessionId(() => 0.5), 'SOP-550000');
  assert.equal(generateSessionId(() => 0.9999999), 'SOP-999999');
});

test('normalizeSessionId and isValidSessionId handle common user input variations', () => {
  assert.equal(normalizeSessionId('482917'), 'SOP-482917');
  assert.equal(normalizeSessionId('sop482917'), 'SOP-482917');
  assert.equal(normalizeSessionId('  sop - 482917 '), 'SOP-482917');
  assert.equal(isValidSessionId('482917'), true);
  assert.equal(isValidSessionId('SOP-482917'), true);
  assert.equal(isValidSessionId('123'), false);
  assert.equal(isValidSessionId(''), false);
});

test('toPeerBrokerId namespaces IDs consistently', () => {
  assert.equal(toPeerBrokerId('SOP-482917'), 'ghostdesk-v2-sop-482917');
  assert.equal(toPeerBrokerId('482917'), 'ghostdesk-v2-sop-482917');
});

test('formatFileSize formats bytes, KB, and MB cleanly', () => {
  assert.equal(formatFileSize(0), '0 B');
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(2048), '2.0 KB');
  assert.equal(formatFileSize(150 * 1024), '150 KB');
  assert.equal(formatFileSize(2.5 * 1024 * 1024), '2.50 MB');
  assert.equal(formatFileSize(25 * 1024 * 1024), '25.0 MB');
});

test('validateFileSize enforces 25 MB limit and rejects empty files', () => {
  assert.equal(validateFileSize(0).valid, false);
  assert.equal(validateFileSize(1024).valid, true);
  assert.equal(validateFileSize(MAX_FILE_SIZE_BYTES).valid, true);
  assert.equal(validateFileSize(MAX_FILE_SIZE_BYTES + 1).valid, false);
  assert.equal(validateFileSize(MAX_FILE_SIZE_BYTES + 1).error?.code, 'file-too-large');
});

test('calculateTransferProgress clamps between 0 and 100', () => {
  assert.equal(calculateTransferProgress(0, 10), 0);
  assert.equal(calculateTransferProgress(5, 10), 50);
  assert.equal(calculateTransferProgress(12, 10), 100);
  assert.equal(calculateTransferProgress(0, 0), 100);
});

test('appendChatMessage deduplicates by ID', () => {
  const m1 = { id: 'a1', sender: 'host' as const, text: 'Hola', timestamp: 1 };
  const m2 = { id: 'a2', sender: 'viewer' as const, text: 'Buenas', timestamp: 2 };
  const after1 = appendChatMessage([], m1);
  const afterDup = appendChatMessage(after1, m1);
  const after2 = appendChatMessage(afterDup, m2);
  assert.equal(afterDup.length, 1);
  assert.equal(after2.length, 2);
});

test('Spanish error mappers return localized messages for key failures', () => {
  const denied = mapMediaErrorToSpanish({ name: 'NotAllowedError' }, 'screen');
  assert.equal(denied.code, 'screen-denied');
  assert.match(denied.title, /Permiso/i);

  const unsupported = mapMediaErrorToSpanish({ name: 'NotSupportedError' }, 'screen');
  assert.equal(unsupported.code, 'screen-unsupported');

  const missingPeer = mapPeerErrorToSpanish('peer-unavailable', 'SOP-482917');
  assert.equal(missingPeer.code, 'peer-unavailable');
  assert.match(missingPeer.message, /SOP-482917/);
});

test('buildInviteUrl and extractInviteIdFromSearch roundtrip cleanly', () => {
  const url = buildInviteUrl('https://ghostdesk.example', '/', '482917');
  assert.equal(url, 'https://ghostdesk.example/?id=SOP-482917');
  assert.equal(extractInviteIdFromSearch('?id=482917'), 'SOP-482917');
  assert.equal(extractInviteIdFromSearch('?id=sop-482917'), 'SOP-482917');
  assert.equal(extractInviteIdFromSearch('?id=invalid'), null);
  assert.equal(extractInviteIdFromSearch(''), null);
});

test('formatDuration handles seconds, minutes, and hours', () => {
  assert.equal(formatDuration(0), '00:00');
  assert.equal(formatDuration(65), '01:05');
  assert.equal(formatDuration(3661), '01:01:01');
});

test('formatChatTranscript includes GhostDesk header and sender labels', () => {
  const txt = formatChatTranscript(
    'SOP-482917',
    [
      { id: '1', sender: 'host', text: 'Listo', timestamp: 1700000000000 },
      { id: '2', sender: 'viewer', text: 'Revisa este comando', timestamp: 1700000060000 },
    ],
    'viewer'
  );
  assert.match(txt, /GhostDesk/);
  assert.match(txt, /SOP-482917/);
  assert.match(txt, /Persona guiada: Listo/);
  assert.match(txt, /Tú: Revisa este comando/);
});
