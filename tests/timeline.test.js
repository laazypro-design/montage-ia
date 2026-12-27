import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSilences, makeActiveSegments, videoFilter } from '../src/timeline.js';
import { normalizeEvidence, hasEvidenceOverlap } from '../src/evidence.js';

test('parseSilences pairs starts and ends and closes trailing silence', () => {
  assert.deepEqual(parseSilences('silence_start: 1.25\nsilence_end: 2.5\nsilence_start: 8'), [[1.25, 2.5], [8, Infinity]]);
});

test('parseSilences clamps negative start to zero', () => {
  assert.deepEqual(parseSilences('silence_start: -0.2\nsilence_end: 0.4'), [[0, 0.4]]);
});

test('makeActiveSegments keeps content around silent intervals', () => {
  assert.deepEqual(makeActiveSegments(10, [[2, 4], [7, 8]]), [[0, 2], [4, 7], [8, 10]]);
});

test('makeActiveSegments preserves whole clip when all of it is silent', () => {
  assert.deepEqual(makeActiveSegments(5, [[0, 8]]), [[0, 5]]);
});

test('makeActiveSegments drops invalid duration', () => {
  assert.deepEqual(makeActiveSegments(0, []), []);
});

test('videoFilter selects horizontal, vertical and original dimensions', () => {
  assert.match(videoFilter('16:9'), /1280:720/);
  assert.match(videoFilter('9:16'), /720:1280/);
  assert.match(videoFilter('original'), /trunc\(iw\/2\)/);
});

test('normalizeEvidence removes French accents and punctuation', () => {
  assert.deepEqual(normalizeEvidence('Éléphant, réaction drôle !'), ['elephant','reaction','drole']);
});

test('hasEvidenceOverlap accepts a concrete word found in transcript evidence', () => {
  assert.equal(hasEvidenceOverlap('une foule applaudit', 'La foule applaudit très fort'), true);
});

test('hasEvidenceOverlap rejects unrelated visual requests', () => {
  assert.equal(hasEvidenceOverlap('voiture rouge', 'Une personne parle devant une table'), false);
});
