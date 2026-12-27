import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../cloudflare/worker.js';

test('quota-backed API routes reject unauthenticated requests', async () => {
  for (const path of ['/plan/generate', '/elevenlabs/tts', '/whisper/transcribe', '/vision/analyze', '/pixabay/search', '/pixabay/download']) {
    const response = await worker.fetch(new Request('https://worker.example' + path, { method: path === '/pixabay/search' || path === '/pixabay/download' ? 'GET' : 'POST' }), {});
    assert.equal(response.status, 401, path + ' should require a valid session');
  }
});

test('health endpoint remains available without exposing secrets', async () => {
  const response = await worker.fetch(new Request('https://worker.example/health'), {});
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(Object.hasOwn(body, 'secrets'), false);
});
