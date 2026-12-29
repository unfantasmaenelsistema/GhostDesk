import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_STUN_SERVERS,
  EMPTY_TURN_CONFIG,
  TURN_STORAGE_KEY,
  buildIceServers,
  clearTurnConfig,
  loadTurnConfig,
  saveTurnConfig,
  validateCustomTurnConfig,
  validateTurnUrl,
} from './networkConfig';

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

test('DEFAULT_STUN_SERVERS includes both required Google STUN URLs', () => {
  const urls = DEFAULT_STUN_SERVERS.map((s) => s.urls);
  assert.deepEqual(urls, ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302']);
});

test('validateTurnUrl accepts valid turn/turns/stun URLs and rejects invalid ones', () => {
  assert.equal(validateTurnUrl('turn:turn.example.com:3478').valid, true);
  assert.equal(validateTurnUrl('turns:relay.example.com:5349?transport=tcp').valid, true);
  assert.equal(validateTurnUrl('stun:stun.example.com:19302').valid, true);
  assert.equal(validateTurnUrl('').valid, false);
  assert.equal(validateTurnUrl('https://turn.example.com').valid, false);
  assert.equal(validateTurnUrl('turn:bad host.com:3478').valid, false);
});

test('validateCustomTurnConfig requires user and credential for enabled TURN servers', () => {
  assert.equal(validateCustomTurnConfig(EMPTY_TURN_CONFIG).valid, true);

  const missingCreds = validateCustomTurnConfig({
    enabled: true,
    url: 'turn:relay.example.com:3478',
    username: '',
    credential: '',
  });
  assert.equal(missingCreds.valid, false);

  const missingPass = validateCustomTurnConfig({
    enabled: true,
    url: 'turn:relay.example.com:3478',
    username: 'soporte',
    credential: '   ',
  });
  assert.equal(missingPass.valid, false);

  const validTurn = validateCustomTurnConfig({
    enabled: true,
    url: ' turn:relay.example.com:3478 ',
    username: ' soporte ',
    credential: 'secreto',
  });
  assert.equal(validTurn.valid, true);
  assert.equal(validTurn.normalized.url, 'turn:relay.example.com:3478');
  assert.equal(validTurn.normalized.username, 'soporte');
});

test('buildIceServers keeps default STUN servers and appends valid custom TURN', () => {
  const onlyStun = buildIceServers(EMPTY_TURN_CONFIG);
  assert.equal(onlyStun.length, 2);

  const withTurn = buildIceServers({
    enabled: true,
    url: 'turns:relay.example.com:5349',
    username: 'alice',
    credential: 'pw',
  });
  assert.equal(withTurn.length, 3);
  assert.deepEqual(withTurn[2], {
    urls: 'turns:relay.example.com:5349',
    username: 'alice',
    credential: 'pw',
  });
});

test('save/load/clear TURN config roundtrips through storage', () => {
  const storage = createMemoryStorage();
  assert.deepEqual(loadTurnConfig(storage), EMPTY_TURN_CONFIG);

  const custom = {
    enabled: true,
    url: 'turn:relay.test:3478',
    username: 'u1',
    credential: 'p1',
  };
  saveTurnConfig(custom, storage);
  assert.ok(storage.getItem(TURN_STORAGE_KEY));
  assert.deepEqual(loadTurnConfig(storage), custom);

  clearTurnConfig(storage);
  assert.deepEqual(loadTurnConfig(storage), EMPTY_TURN_CONFIG);
});
