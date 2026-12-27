import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('every statically referenced UI id exists in index.html', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const source = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  const ids = new Set([...html.matchAll(/\\bid="([^"]+)"/g)].map(match => match[1]));
  const refs = new Set([...source.matchAll(/\\$\\(['"]([^'"]+)['"]\\)/g)].map(match => match[1]));
  const missing = [...refs].filter(id => !ids.has(id));
  assert.deepEqual(missing, [], 'Missing DOM ids: ' + missing.join(', '));
});
