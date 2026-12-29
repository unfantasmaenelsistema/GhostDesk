import test from 'node:test';
import assert from 'node:assert/strict';
import { STROKE_TTL_MS } from './annotations';
import { cleanFileName, expectedChunkCount, parseDataMessage } from './protocol';
import { FILE_CHUNK_SIZE_BYTES } from './sessionUtils';

const file = (over: object) => ({
  type: 'file-start',
  payload: { id: 'f', name: 'a.txt', size: 10, mimeType: '', totalChunks: 1, ...over },
});

test('descarta mensajes que no son del protocolo', () => {
  for (const raw of [null, 'hola', 5, {}, { type: 'otro' }, { type: 'chat' }]) {
    assert.equal(parseDataMessage(raw, 'viewer'), null);
  }
});

test('el autor y la hora del chat no se toman del mensaje', () => {
  const msg = parseDataMessage(
    { type: 'chat', payload: { id: '1', sender: 'host', text: 'hola', timestamp: 1 } },
    'viewer',
    5000
  );
  assert.deepEqual(msg, {
    type: 'chat',
    payload: { id: '1', sender: 'viewer', text: 'hola', timestamp: 5000 },
  });
});

test('file-start exige tamaño y número de bloques coherentes', () => {
  assert.ok(parseDataMessage(file({}), 'viewer'));
  for (const bad of [
    { totalChunks: -5 },
    { totalChunks: 1e9 },
    { size: 0 },
    { size: NaN },
    { size: 26 * 1024 * 1024, totalChunks: expectedChunkCount(26 * 1024 * 1024) },
  ]) {
    assert.equal(parseDataMessage(file(bad), 'viewer'), null);
  }
});

test('file-chunk rechaza índices y tamaños fuera de rango', () => {
  const chunk = (index: unknown, bytes: number) =>
    parseDataMessage(
      { type: 'file-chunk', payload: { id: 'f', index, chunk: new ArrayBuffer(bytes) } },
      'viewer'
    );
  assert.ok(chunk(0, FILE_CHUNK_SIZE_BYTES));
  assert.equal(chunk(-1, 10), null);
  assert.equal(chunk('length', 10), null);
  assert.equal(chunk(0, FILE_CHUNK_SIZE_BYTES + 1), null);
});

test('los trazos caducan con el reloj propio y se limpian los puntos inválidos', () => {
  const msg = parseDataMessage(
    {
      type: 'annotation-stroke',
      payload: { id: 's', color: 'url(x)', points: [null, { x: 2, y: 0.5 }], expiresAt: 9e15 },
    },
    'viewer',
    1000
  );
  assert.ok(msg && msg.type === 'annotation-stroke');
  assert.deepEqual(msg.payload.points, [{ x: 1, y: 0.5 }]);
  assert.equal(msg.payload.expiresAt, 1000 + STROKE_TTL_MS);
  assert.equal(msg.payload.color, '#22d3ee');
});

test('cleanFileName quita rutas y marcas de dirección', () => {
  assert.equal(cleanFileName('../../x\u202Etxt.exe'), '.._.._xtxt.exe');
  assert.equal(cleanFileName(''), 'archivo');
});
