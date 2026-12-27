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


test('a valid bearer session passes the Worker authentication gate', async () => {
  const secret = 'unit-test-session-secret';
  const encode = value => btoa(String.fromCharCode(...new TextEncoder().encode(value)))
    .replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  const header = encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = encode(JSON.stringify({ sub: 'test-user', exp: Math.floor(Date.now() / 1000) + 60 }));
  const signingInput = header + '.' + payload;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(signingInput)));
  const token = signingInput + '.' + btoa(String.fromCharCode(...signature)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  const response = await worker.fetch(new Request('https://worker.example/plan/generate', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: 'test', clips: [{ duree_secondes: 1 }] })
  }), { GOOGLE_CLIENT_SECRET: secret });
  assert.equal(response.status, 503, 'valid token should pass auth and reach the AI binding check');
});
