import { FFmpeg } from '@ffmpeg/ffmpeg';
import { toBlobURL } from '@ffmpeg/util';
import './style.css';

const $ = (id) => document.getElementById(id);
const input = $('video-file');
const start = $('start');
const ffmpeg = new FFmpeg();
let selectedFile = null;
let outputUrl = null;
let ffmpegReady = false;

const showError = (message) => {
  $('error').textContent = message;
  $('error').classList.remove('hidden');
};
const setProgress = (percent, title, detail) => {
  const safePercent = Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : 0;
  $('progress-wrap').classList.remove('hidden');
  $('progress-bar').style.width = `${safePercent}%`;
  $('progress-percent').textContent = `${Math.round(safePercent)}%`;
  $('progress-title').textContent = title;
  $('progress-detail').textContent = detail;
};

input.addEventListener('change', () => {
  selectedFile = input.files?.[0] || null;
  $('error').classList.add('hidden');
  $('result').classList.add('hidden');
  if (outputUrl) URL.revokeObjectURL(outputUrl);
  outputUrl = null;
  $('preview').removeAttribute('src');
  $('preview').load();
  if (!selectedFile) {
    $('file-summary').classList.add('hidden');
    start.disabled = true;
    return;
  }
  const sizeMB = selectedFile.size / 1024 / 1024;
  $('file-summary').textContent = `${selectedFile.name} · ${sizeMB.toFixed(1)} Mo`;
  $('file-summary').classList.remove('hidden');
  start.disabled = sizeMB > 150;
  if (sizeMB > 150) showError('Cette version limite les fichiers à 150 Mo pour protéger la mémoire de ton Chromebook (4 Go). Choisis une vidéo plus légère.');
});

const dropzone = $('dropzone');
for (const eventName of ['dragenter', 'dragover']) {
  dropzone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropzone.classList.add('drag');
  });
}
for (const eventName of ['dragleave', 'drop']) {
  dropzone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropzone.classList.remove('drag');
  });
}
dropzone.addEventListener('drop', (event) => {
  const file = event.dataTransfer?.files?.[0];
  if (!file) return;
  const transfer = new DataTransfer();
  transfer.items.add(file);
  input.files = transfer.files;
  input.dispatchEvent(new Event('change'));
});

async function loadEngine() {
  if (ffmpegReady) return;
  setProgress(3, 'Chargement du moteur vidéo…', 'Téléchargement initial du moteur FFmpeg WebAssembly (~30 Mo). Une connexion stable est nécessaire.');
  const base = `${import.meta.env.BASE_URL}ffmpeg/`;
  await ffmpeg.load({
    coreURL: await toBlobURL(`${base}ffmpeg-core.js`, 'text/javascript'),
    wasmURL: await toBlobURL(`${base}ffmpeg-core.wasm`, 'application/wasm'),
  });
  ffmpegReady = true;
}

function parseSilences(logText) {
  const starts = [...logText.matchAll(/silence_start:\s*(-?\d+(?:\.\d+)?)/g)].map(m => Number(m[1]));
  const ends = [...logText.matchAll(/silence_end:\s*(-?\d+(?:\.\d+)?)/g)].map(m => Number(m[1]));
  return starts.map((start, index) => [Math.max(0, start), ends[index] ?? Infinity]);
}

function makeActiveSegments(duration, silences) {
  const active = [];
  let cursor = 0;
  for (const [silenceStart, silenceEnd] of silences) {
    const cutStart = Math.min(duration, silenceStart);
    const cutEnd = Math.min(duration, silenceEnd);
    if (cutStart - cursor > 0.12) active.push([cursor, cutStart]);
    cursor = Math.max(cursor, cutEnd);
  }
  if (duration - cursor > 0.12) active.push([cursor, duration]);
  return active.length ? active : [[0, duration]];
}

function videoFilter(ratio) {
  if (ratio === '16:9') return 'scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,setsar=1';
  if (ratio === '9:16') return 'scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(oh-ih)/2,setsar=1';
  return 'scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1';
}

async function runMontage() {
  if (!selectedFile) return;
  start.disabled = true;
  $('error').classList.add('hidden');
  $('result').classList.add('hidden');
  const logLines = [];
  const onLog = ({ message }) => logLines.push(message);
  const onProgress = ({ progress }) => {
    const safeProgress = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0;
    setProgress(35 + safeProgress * 60, 'Création du MP4…', 'Garde cet onglet ouvert jusqu’à la fin.');
  };
  ffmpeg.on('log', onLog);
  const inputName = `rush.${selectedFile.name.split('.').pop().toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp4'}`;
  const outputName = 'montage-ai.mp4';
  try {
    await loadEngine();
    setProgress(12, 'Lecture de la vidéo…', 'Préparation du fichier dans le moteur local.');
    await ffmpeg.writeFile(inputName, new Uint8Array(await selectedFile.arrayBuffer()));

    setProgress(18, 'Analyse de la vidéo…', 'Lecture des informations et recherche des pauses audio.');
    logLines.length = 0;
    await ffmpeg.exec(['-i', inputName, '-f', 'null', '-']);
    const probeLog = logLines.join('\n');
    const durationMatch = probeLog.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
    if (!durationMatch) throw new Error('Durée vidéo non détectée. Essaie un fichier MP4 courant.');
    const duration = Number(durationMatch[1]) * 3600 + Number(durationMatch[2]) * 60 + Number(durationMatch[3]);
    if (!Number.isFinite(duration) || duration <= 0) throw new Error('La durée de cette vidéo est invalide.');
    const hasAudio = /Stream #0:\d+[^\n]*Audio:/i.test(probeLog);
    let silences = [];
    if (hasAudio) {
      logLines.length = 0;
      const detectCode = await ffmpeg.exec([
        '-i', inputName, '-vn', '-af',
        `silencedetect=noise=${$('threshold').value}dB:d=${$('silence-duration').value}`,
        '-f', 'null', '-'
      ]);
      if (detectCode !== 0) throw new Error('Analyse audio impossible. Essaie un autre fichier vidéo.');
      silences = parseSilences(logLines.join('\n'));
    }
    const segments = makeActiveSegments(duration, silences);
    const kept = segments.reduce((sum, segment) => sum + segment[1] - segment[0], 0);
    const ratio = $('ratio').value;
    const shape = videoFilter(ratio);

    setProgress(32, 'Préparation des coupes…', `${segments.length} segment(s) conservé(s).${hasAudio ? ' Encodage de la vidéo et du son.' : ' Aucun son détecté : export vidéo sans piste audio.'}`);
    const filters = [];
    const concatParts = [];
    // Each input stream is split before trimming so FFmpeg never has to
    // consume the same input pad from multiple filters.
    filters.push(`[0:v]split=${segments.length}${segments.map((_, i) => `[vsrc${i}]`).join('')}`);
    if (hasAudio) {
      filters.push(`[0:a]asplit=${segments.length}${segments.map((_, i) => `[asrc${i}]`).join('')}`);
    }
    segments.forEach(([from, to], index) => {
      filters.push(`[vsrc${index}]trim=start=${from.toFixed(3)}:end=${to.toFixed(3)},setpts=PTS-STARTPTS,${shape}[v${index}]`);
      if (hasAudio) {
        filters.push(`[asrc${index}]atrim=start=${from.toFixed(3)}:end=${to.toFixed(3)},asetpts=PTS-STARTPTS[a${index}]`);
        concatParts.push(`[v${index}][a${index}]`);
      } else {
        concatParts.push(`[v${index}]`);
      }
    });
    filters.push(hasAudio
      ? `${concatParts.join('')}concat=n=${segments.length}:v=1:a=1[outv][outa]`
      : `${concatParts.join('')}concat=n=${segments.length}:v=1:a=0[outv]`);

    const args = ['-i', inputName, '-filter_complex', filters.join(';'), '-map', '[outv]'];
    if (hasAudio) args.push('-map', '[outa]');
    args.push('-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '28', '-threads', '1', '-pix_fmt', 'yuv420p');
    if (hasAudio) args.push('-c:a', 'aac', '-b:a', '128k');
    args.push('-movflags', '+faststart', outputName);

    ffmpeg.on('progress', onProgress);
    const code = await ffmpeg.exec(args);
    if (code !== 0) throw new Error('FFmpeg n’a pas pu terminer le rendu. Essaie une vidéo plus courte ou en 720p.');
    setProgress(97, 'Préparation du téléchargement…', 'Presque terminé.');
    const data = await ffmpeg.readFile(outputName);
    outputUrl = URL.createObjectURL(new Blob([data], { type: 'video/mp4' }));
    $('preview').src = outputUrl;
    $('download').href = outputUrl;
    $('stats').textContent = `Durée estimée conservée : ${Math.round(kept)} s sur ${Math.round(duration)} s · ${segments.length} segment(s)${hasAudio ? '' : ' · sans audio'}`;
    $('result').classList.remove('hidden');
    setProgress(100, 'Montage terminé !', 'Ton fichier MP4 est prêt à être téléchargé.');
  } catch (error) {
    $('progress-wrap').classList.add('hidden');
    showError(error?.message || 'Une erreur inconnue est survenue.');
  } finally {
    ffmpeg.off('log', onLog);
    ffmpeg.off('progress', onProgress);
    try { await ffmpeg.deleteFile(inputName); } catch {}
    try { await ffmpeg.deleteFile(outputName); } catch {}
    start.disabled = !selectedFile || selectedFile.size > 150 * 1024 * 1024;
  }
}
start.addEventListener('click', runMontage);
