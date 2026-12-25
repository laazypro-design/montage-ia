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
        pexels: Boolean(env.PEXELS_API_KEY),
        whisper: Boolean(env.AI)
      } }, 200, origin);
    }

    if (url.pathname === "/pexels/videos" && request.method === "GET") {
      if (!env.PEXELS_API_KEY) return fail("Clé Pexels non configurée dans les secrets Cloudflare.", 503, origin);
      const query = (url.searchParams.get("query") || "").trim().slice(0, 100);
      if (!query) return fail("Ajoute un terme de recherche.", 400, origin);
      const orientation = url.searchParams.get("orientation");
      const target = new URL("https://api.pexels.com/v1/videos/search");
      target.searchParams.set("query", query);
      target.searchParams.set("per_page", "12");
      if (["landscape", "portrait", "square"].includes(orientation)) target.searchParams.set("orientation", orientation);
      const upstream = await fetch(target, { headers: { Authorization: env.PEXELS_API_KEY } });
      const data = await upstream.json();
      return json(upstream.ok ? data : { error: "Erreur Pexels", details: data }, upstream.status, origin);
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
