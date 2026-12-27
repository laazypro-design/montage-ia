const STOP_WORDS = new Set([
  'dans','avec','pour','mais','donc','alors','cette','celui','celle','video',
  'image','moment','scene','plan','clip','faire','etre','avoir','plus','tres',
  'comme','that','this','from','with','into','leur','leurs','nous','vous'
]);

export function normalizeEvidence(value) {
  return String(value ?? '')
    .toLocaleLowerCase('fr')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(word => word.length >= 4 && !STOP_WORDS.has(word));
}

export function hasEvidenceOverlap(query, evidence) {
  const evidenceWords = new Set(normalizeEvidence(evidence));
  return normalizeEvidence(query).some(word => evidenceWords.has(word));
}
