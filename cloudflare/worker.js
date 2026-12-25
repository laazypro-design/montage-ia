const ALLOWED_ORIGINS = new Set([
  "https://laazypro-design.github.io",
  "http://localhost:5173"
]);

function cors(origin) {
  const allowed = ALLOWED_ORIGINS.has(origin) ? origin : "https://laazypro-design.github.io";
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin"
  };
}
function json(data, status = 200, origin = "") {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...cors(origin) }
  });
}
function fail(message, status, origin) { return json({ error: message }, status, origin); }

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors(origin) });
    }
    if (!ALLOWED_ORIGINS.has(origin) && origin !== "") return fail("Origine non autorisée.", 403, origin);

    if (url.pathname === "/health" && request.method === "GET") {
      return json({ ok: true, services: {
        elevenlabs: Boolean(env.ELEVENLABS_API_KEY),
        whisper: Boolean(env.AI),
        vision: Boolean(env.AI)
      } }, 200, origin);
    }

    if (url.pathname === "/elevenlabs/tts" && request.method === "POST") {
      if (!env.ELEVENLABS_API_KEY) return fail("Clé ElevenLabs non configurée dans les secrets Cloudflare.", 503, origin);
      const body = await request.json().catch(() => null);
      const text = String(body?.text || "").trim();
      const voiceId = String(body?.voice_id || "JBFqnCBsd6RMkjVDRZzb").trim();
      if (!text || text.length > 2500) return fail("Texte requis (maximum 2 500 caractères).", 400, origin);
      const upstream = await fetch("https://api.elevenlabs.io/v1/text-to-speech/" + encodeURIComponent(voiceId), {
        method: "POST",
        headers: { "xi-api-key": env.ELEVENLABS_API_KEY, "Content-Type": "application/json", Accept: "audio/mpeg" },
        body: JSON.stringify({ text, model_id: "eleven_multilingual_v2", output_format: "mp3_44100_128" })
      });
      if (!upstream.ok) {
        const details = await upstream.text();
        return fail("ElevenLabs : " + details.slice(0, 500), upstream.status, origin);
      }
      return new Response(upstream.body, {
        headers: { ...cors(origin), "Content-Type": "audio/mpeg", "Cache-Control": "no-store" }
      });
    }

    if (url.pathname === "/vision/analyze" && request.method === "POST") {
      if (!env.AI) return fail("Active le binding Workers AI nommé AI dans Cloudflare.", 503, origin);
      const form = await request.formData();
      const file = form.get("file");
      const question = String(form.get("question") || "Décris cette image pour un monteur vidéo.").trim().slice(0, 1200);
      if (!(file instanceof File) || !file.type.startsWith("image/")) return fail("Choisis un fichier image valide.", 400, origin);
      if (file.size > 5 * 1024 * 1024) return fail("Image limitée à 5 Mo.", 413, origin);
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = "";
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      const image = "data:" + (file.type || "image/jpeg") + ";base64," + btoa(binary);
      try {
        const result = await env.AI.run("@cf/moondream/moondream3.1-9B-A2B", {
          task: "query",
          image,
          question
        });
        const answer = result?.answer || result?.description || result?.text || "";
        if (!answer) return fail("Moondream n'a pas renvoyé de description exploitable.", 502, origin);
        return json({ ok: true, model: "@cf/moondream/moondream3.1-9B-A2B", answer }, 200, origin);
      } catch (e) {
        return fail("Analyse Moondream impossible : " + String(e?.message || e).slice(0, 400), 502, origin);
      }
    }

    if (url.pathname === "/whisper/transcribe" && request.method === "POST") {
      if (!env.AI) return fail("Active le binding Workers AI nommé AI dans Cloudflare.", 503, origin);
      const form = await request.formData();
      const file = form.get("file");
      if (!(file instanceof File)) return fail("Choisis un fichier audio.", 400, origin);
      if (file.size > 20 * 1024 * 1024) return fail("Fichier limité à 20 Mo pour préserver le quota gratuit.", 413, origin);
      const bytes = new Uint8Array(await file.arrayBuffer());
      const audio = Array.from(bytes);
      const result = await env.AI.run("@cf/openai/whisper", { audio });
      return json({ text: result?.text || "", segments: result?.segments || [] }, 200, origin);
    }

    return fail("Route inconnue.", 404, origin);
  }
};
