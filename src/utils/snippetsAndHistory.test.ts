import test from 'node:test';
import assert from 'node:assert/strict';
import { addSnippet, loadSnippets, removeSnippet, saveSnippets } from './snippets';
import {
  MAX_HISTORY_ENTRIES,
  appendSessionHistory,
  loadPrivateNote,
  loadSessionHistory,
  removeSessionHistoryEntry,
  savePrivateNote,
  saveSessionHistory,
} from './sessionHistory';
import { clampPan, clampZoom } from './annotations';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
}

test('snippets add, remove, and roundtrip through storage', () => {
  const storage = createMemoryStorage();
  const initial = loadSnippets(storage);
  assert.ok(initial.length >= 3);

  const added = addSnippet(initial, 'Ver discos', 'df -h', 'custom-1');
  assert.equal(added[0].id, 'custom-1');
  assert.equal(added[0].text, 'df -h');

  saveSnippets(added, storage);
  assert.equal(loadSnippets(storage)[0].id, 'custom-1');

  const removed = removeSnippet(added, 'custom-1');
  assert.equal(removed.some((s) => s.id === 'custom-1'), false);
});

test('session history caps at MAX_HISTORY_ENTRIES, deduplicates, and removes cleanly', () => {
  const storage = createMemoryStorage();
  let entries = loadSessionHistory(storage);
  assert.equal(entries.length, 0);

  for (let i = 0; i < MAX_HISTORY_ENTRIES + 5; i++) {
    entries = appendSessionHistory(entries, {
      id: `s-${i}`,
      sessionId: `SOP-${1000 + i}`,
      role: 'viewer',
      peerName: 'Carlos',
      endedAt: i,
      durationSec: 60,
      messageCount: 2,
      fileCount: 0,
    });
  }
  assert.equal(entries.length, MAX_HISTORY_ENTRIES);
  assert.equal(entries[0].id, `s-${MAX_HISTORY_ENTRIES + 4}`);

  saveSessionHistory(entries, storage);
  assert.equal(loadSessionHistory(storage).length, MAX_HISTORY_ENTRIES);

  const filtered = removeSessionHistoryEntry(entries, entries[0].id);
  assert.equal(filtered.length, MAX_HISTORY_ENTRIES - 1);
});

test('private notes persist per session ID and clear on empty string', () => {
  const storage = createMemoryStorage();
  savePrivateNote('SOP-1111', 'Verificar driver GPU', storage);
  assert.equal(loadPrivateNote('SOP-1111', storage), 'Verificar driver GPU');
  assert.equal(loadPrivateNote('SOP-2222', storage), '');

  savePrivateNote('SOP-1111', '', storage);
  assert.equal(loadPrivateNote('SOP-1111', storage), '');
});

test('clampZoom and clampPan keep viewport bounded cleanly', () => {
  assert.equal(clampZoom(0.5), 1);
  assert.equal(clampZoom(2.123), 2.12);
  assert.equal(clampZoom(5), 3);

  assert.deepEqual(clampPan(100, 100, 800, 600, 1), { x: 0, y: 0 });
  assert.deepEqual(clampPan(999, -999, 800, 600, 2), { x: 400, y: -300 });
});
