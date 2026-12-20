// Enregistre la réponse orale pour la faire transcrire par Whisper côté serveur.
// L'audio est converti en WAV 16 kHz mono (le format attendu par Whisper) et
// n'est jamais stocké : il part une fois vers l'API, puis il est oublié.

export const canRecord = Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder && (window.AudioContext || window.webkitAudioContext));

const RATE = 16000;
const MAX_SECONDS = 140; // limite acceptée par l'API

export function createRecorder() {
  let stream = null;
  let rec = null;
  let chunks = [];
  let startedAt = 0;

  return {
    async start() {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      });
      chunks = [];
      rec = new MediaRecorder(stream);
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.start(1000);
      startedAt = Date.now();
    },

    /** Arrête et renvoie l'audio en WAV base64, ou null si rien d'exploitable. */
    async stop() {
      if (!rec) return null;
      const done = new Promise((r) => (rec.onstop = r));
      if (rec.state !== "inactive") rec.stop();
      await done;
      stream.getTracks().forEach((t) => t.stop());
      const type = rec.mimeType;
      rec = null;
      if (Date.now() - startedAt < 800 || !chunks.length) return null;
      return toWavBase64(new Blob(chunks, { type }));
    },

    cancel() {
      try { rec?.stop(); } catch { /* déjà arrêté */ }
      stream?.getTracks().forEach((t) => t.stop());
      rec = null;
    },

    get recording() {
      return Boolean(rec);
    },
  };
}

async function toWavBase64(blob) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const ctx = new Ctx();
  let decoded;
  try {
    decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
  } finally {
    ctx.close();
  }
  const seconds = Math.min(decoded.duration, MAX_SECONDS);
  const offline = new OfflineAudioContext(1, Math.ceil(seconds * RATE), RATE);
  const src = offline.createBufferSource();
  src.buffer = decoded;
  src.connect(offline.destination);
  src.start();
  const pcm = (await offline.startRendering()).getChannelData(0);
  return base64(encodeWav(pcm));
}

function encodeWav(samples) {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF"); v.setUint32(4, 36 + samples.length * 2, true); str(8, "WAVE");
  str(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, "data"); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const x = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
  }
  return new Uint8Array(buf);
}

function base64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
