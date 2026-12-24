export function parseSilences(logText) {
  const starts = [...logText.matchAll(/silence_start:\s*(-?\d+(?:\.\d+)?)/g)].map(m => Number(m[1]));
  const ends = [...logText.matchAll(/silence_end:\s*(-?\d+(?:\.\d+)?)/g)].map(m => Number(m[1]));
  return starts.map((start, index) => [Math.max(0, start), ends[index] ?? Infinity]);
}

export function makeActiveSegments(duration, silences) {
  if (!Number.isFinite(duration) || duration <= 0) return [];
  const active = [];
  let cursor = 0;
  for (const [silenceStart, silenceEnd] of silences) {
    const cutStart = Math.min(duration, Math.max(0, silenceStart));
    const cutEnd = Math.min(duration, Math.max(cutStart, silenceEnd));
    if (cutStart - cursor > 0.12) active.push([cursor, cutStart]);
    cursor = Math.max(cursor, cutEnd);
  }
  if (duration - cursor > 0.12) active.push([cursor, duration]);
  return active.length ? active : [[0, duration]];
}

export function videoFilter(ratio) {
  if (ratio === '16:9') return 'scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,setsar=1';
  if (ratio === '9:16') return 'scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(oh-ih)/2,setsar=1';
  return 'scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1';
}
