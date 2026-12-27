const ALLOWED_ORIGINS = new Set([
  "https://laazypro-design.github.io",
  "http://localhost:5173"
]);

function cors(origin) {
  const allowed = ALLOWED_ORIGINS.has(origin) ? origin : "https://laazypro-design.github.io";
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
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

const GOOGLE_CLIENT_ID = "1023472778829-inpjr14m2e6ginkd7t46tvmck0k315ae.apps.googleusercontent.com";
const APP_URL = "https://laazypro-design.github.io/montage-ia/";
const REDIRECT_URI = "https://montage-ai-api.laazy-pro.workers.dev/auth/google/callback";
const sessionSecret = env => env.SESSION_SECRET || env.GOOGLE_CLIENT_SECRET;
async function passwordHash(password, salt) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({name:"PBKDF2",salt:new TextEncoder().encode(salt),iterations:150000,hash:"SHA-256"},key,256);
  return b64url(bits);
}
const b64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
async function signSession(payload, secret) {
  const enc = new TextEncoder();
  const header = b64url(enc.encode(JSON.stringify({alg:"HS256",typ:"JWT"})));
  const body = b64url(enc.encode(JSON.stringify(payload)));
  const data = header+"."+body;
  const key = await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const sig = await crypto.subtle.sign("HMAC",key,enc.encode(data));
  return data+"."+b64url(sig);
}
async function verifySession(token, secret) {
  try {
    if (!secret || typeof token !== "string" || token.length > 4096) return null;
    const parts = token.split(".");
    if (parts.length !== 3 || parts.some(part => !/^[A-Za-z0-9_-]+$/.test(part))) return null;
    const decode = part => {
      const base64 = part.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - part.length % 4) % 4);
      return new Uint8Array(atob(base64).split("").map(char => char.charCodeAt(0)));
    };
    const header = JSON.parse(new TextDecoder().decode(decode(parts[0])));
    if (header.alg !== "HS256" || header.typ !== "JWT") return null;
    const payload = JSON.parse(new TextDecoder().decode(decode(parts[1])));
    if (!payload || typeof payload.sub !== "string" || !payload.sub || !Number.isFinite(payload.exp) || payload.exp <= Date.now() / 1000) return null;
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    return await crypto.subtle.verify("HMAC", key, decode(parts[2]), new TextEncoder().encode(parts[0] + "." + parts[1])) ? payload : null;
  } catch {
    return null;
  }
}


export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors(origin) });
    }
    if (!ALLOWED_ORIGINS.has(origin) && origin !== "") return fail("Origine non autorisée.", 403, origin);


    if (url.pathname === "/auth/google/start" && request.method === "GET") {
      const state = crypto.randomUUID();
      const target = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      target.search = new URLSearchParams({client_id:GOOGLE_CLIENT_ID,redirect_uri:REDIRECT_URI,response_type:"code",scope:"openid email profile",state,prompt:"select_account"}).toString();
      return new Response(null,{status:302,headers:{Location:target.toString(),"Set-Cookie":"oauth_state="+state+"; HttpOnly; Secure; SameSite=Lax; Path=/auth/google; Max-Age=600",...cors(origin)}});
    }
    if (url.pathname === "/auth/google/callback" && request.method === "GET") {
      const state=url.searchParams.get("state")||"";
      const cookie=request.headers.get("Cookie")||"";
      const saved=(cookie.match(/(?:^|; )oauth_state=([^;]+)/)||[])[1]||"";
      const code=url.searchParams.get("code");
      if(!state||!saved||state!==saved||!code)return new Response("Connexion Google invalide. Retourne dans MONTAGE AI et réessaie.",{status:400});
      if(!env.GOOGLE_CLIENT_SECRET)return new Response("Secret Google manquant dans Cloudflare.",{status:503});
      const tokenResponse=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({code,client_id:GOOGLE_CLIENT_ID,client_secret:env.GOOGLE_CLIENT_SECRET,redirect_uri:REDIRECT_URI,grant_type:"authorization_code"})});
      const tokenData=await tokenResponse.json();
      if(!tokenResponse.ok||!tokenData.id_token)return new Response("Google a refusé la connexion. Vérifie le client OAuth et l'URI de redirection.",{status:401});
      const verify=await fetch("https://oauth2.googleapis.com/tokeninfo?id_token="+encodeURIComponent(tokenData.id_token));
      const profile=await verify.json();
      if(!verify.ok||profile.aud!==GOOGLE_CLIENT_ID||profile.email_verified!=="true")return new Response("Identité Google non vérifiée.",{status:401});
      const session=await signSession({sub:profile.sub,email:profile.email,name:profile.name||"",picture:profile.picture||"",exp:Math.floor(Date.now()/1000)+86400},sessionSecret(env));
      return new Response(null,{status:302,headers:{Location:APP_URL+"#auth_token="+encodeURIComponent(session),"Set-Cookie":"oauth_state=; HttpOnly; Secure; SameSite=Lax; Path=/auth/google; Max-Age=0"}});
    }
    if (url.pathname === "/auth/register" && request.method === "POST") {
      if (!env.DB) return fail("Base de données D1 non configurée (binding DB).",503,origin);
      const body=await request.json().catch(()=>null);
      const email=String(body?.email||"").trim().toLowerCase();
      const password=String(body?.password||"");
      const name=String(body?.name||"").trim().slice(0,80);
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)return fail("Adresse e-mail invalide.",400,origin);
      if(password.length<10||password.length>128)return fail("Le mot de passe doit contenir entre 10 et 128 caractères.",400,origin);
      const salt=b64url(crypto.getRandomValues(new Uint8Array(16)));
      const hash=await passwordHash(password,salt);
      const id=crypto.randomUUID();
      try { await env.DB.prepare("INSERT INTO users (id,email,password_hash,salt,name,created_at) VALUES (?,?,?,?,?,?)").bind(id,email,hash,salt,name,Math.floor(Date.now()/1000)).run(); }
      catch(e){ return fail("Cette adresse e-mail possède déjà un compte.",409,origin); }
      const secret=sessionSecret(env); if(!secret)return fail("Secret de session non configuré.",503,origin);
      const token=await signSession({sub:id,email,name,picture:"",exp:Math.floor(Date.now()/1000)+86400},secret);
      return json({ok:true,token,user:{id,email,name,picture:""}},201,origin);
    }
    if (url.pathname === "/auth/login" && request.method === "POST") {
      if (!env.DB) return fail("Base de données D1 non configurée (binding DB).",503,origin);
      const body=await request.json().catch(()=>null);
      const email=String(body?.email||"").trim().toLowerCase();
      const password=String(body?.password||"");
      if(!email||!password||password.length>128)return fail("E-mail ou mot de passe incorrect.",401,origin);
      const row=await env.DB.prepare("SELECT id,email,password_hash,salt,name FROM users WHERE email=?").bind(email).first();
      if(!row)return fail("E-mail ou mot de passe incorrect.",401,origin);
      const hash=await passwordHash(password,row.salt);
      if(hash!==row.password_hash)return fail("E-mail ou mot de passe incorrect.",401,origin);
      const secret=sessionSecret(env); if(!secret)return fail("Secret de session non configuré.",503,origin);
      const user={id:row.id,email:row.email,name:row.name||"",picture:""};
      const token=await signSession({sub:user.id,email:user.email,name:user.name,picture:"",exp:Math.floor(Date.now()/1000)+86400},secret);
      return json({ok:true,token,user},200,origin);
    }
    if (url.pathname === "/auth/me" && request.method === "GET") {
      if(!sessionSecret(env))return fail("Secret de session non configuré.",503,origin);
      const token=(request.headers.get("Authorization")||"").replace(/^Bearer\s+/i,"");
      const user=await verifySession(token,sessionSecret(env));
      if(!user)return fail("Session expirée ou invalide.",401,origin);
      return json({ok:true,user:{id:user.sub,email:user.email,name:user.name,picture:user.picture}},200,origin);
    }

    // Les services qui consomment des quotas ou des secrets nécessitent une session valide.
    const protectedRoutes = new Set([
      "/elevenlabs/tts", "/plan/generate", "/vision/analyze",
      "/pixabay/search", "/pixabay/download", "/whisper/transcribe"
    ]);
    if (protectedRoutes.has(url.pathname)) {
      const token = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
      let user = null;
      try { user = await verifySession(token, sessionSecret(env)); } catch { user = null; }
      if (!user || !user.sub || !user.exp) return fail("Connecte-toi pour utiliser les services IA.", 401, origin);
    }

    const requestLimits = {
      "/elevenlabs/tts": 32 * 1024,
      "/plan/generate": 2 * 1024 * 1024,
      "/vision/analyze": 6 * 1024 * 1024,
      "/whisper/transcribe": 21 * 1024 * 1024,
      "/pixabay/search": 2048,
      "/pixabay/download": 4096
    };
    const declaredLength = Number(request.headers.get("Content-Length") || 0);
    const requestLimit = requestLimits[url.pathname];
    if (requestLimit && declaredLength > requestLimit) return fail("Requête trop volumineuse pour cette fonction.", 413, origin);

    if (url.pathname === "/health" && request.method === "GET") {
      return json({ ok: true, services: {
        elevenlabs: Boolean(env.ELEVENLABS_API_KEY),
        whisper: Boolean(env.AI),
        vision: Boolean(env.AI),
        montage_plan: Boolean(env.AI)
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


    if (url.pathname === "/plan/generate" && request.method === "POST") {
      if (!env.AI) return fail("Binding Workers AI nommé AI non configuré.", 503, origin);
      const body = await request.json().catch(() => null);
      if (!body || !Array.isArray(body.clips) || !body.clips.length) return fail("Ajoute au moins un clip.", 400, origin);
      if (body.clips.length > 30) return fail("Maximum 30 clips par plan.", 400, origin);
      const prompt = String(body.prompt || "").trim().slice(0, 3000);
      if (!prompt) return fail("Décris le montage souhaité.", 400, origin);
      const system = 'Tu es un monteur vidéo expert en vidéos YouTube de divertissement. Réponds uniquement par un objet JSON valide, sans markdown, conforme à ce schéma : {"title":"...","target_duration_seconds":60,"cuts":[{"clip_index":0,"source_in":0,"source_out":5,"reason":"...","camera":"main|reaction|detail"}],"titles":[{"at":0,"duration":3,"text":"...","style":"bold|subtitle|meme"}],"zooms":[{"at":2,"duration":1.2,"strength":1.25,"reason":"..."}],"audio":[{"type":"music|sfx|voiceover","at":0,"duration":10,"description":"...","volume":0.25}],"voiceover_script":"...","visual_assets":[{"query":"...","at":12,"duration":4,"reason":"..."}],"notes":["..."]}. Respecte strictement les durées des clips. Les temps source_in/source_out sont des secondes dans le clip original. Ne fabrique jamais de paroles ni de timecodes de dialogue. Exploite les segments de transcription et observations visuelles fournis. Cherche les blagues, punchlines, réactions visibles, surprises, moments gênants, tensions, retournements et respirations utiles. Préserve le contexte des conversations et évite les coupes qui rendent une phrase incompréhensible. Les observations visuelles s\'accompagnent éventuellement d\'un scan local des images présentées : frames_processed, frames_dropped et scene_change_candidates. Utilise ces temps comme indices de changements de plan, mais ne prétends jamais reconnaître sémantiquement chaque image; si frames_dropped est supérieur à zéro, le scan n\'est pas exhaustif. Si aucune transcription ou observation n’est fournie, ne prétends pas en disposer. Les effets audio sont des suggestions si les ressources ne sont pas importées. Si une narration améliore réellement le montage, écris un court voiceover_script en français, naturel, sans inventer de citations ni prétendre que le narrateur est une personne réelle; ajoute alors un événement audio de type voiceover avec un début et une durée cohérents. Sinon, voiceover_script doit être une chaîne vide. Ajoute dans visual_assets au maximum 3 idées d\'images d\'illustration Pixabay réellement utiles (plans de coupe), avec requêtes de recherche courtes et concrètes, et des temps/durées dans la timeline finale; laisse visual_assets vide si aucune illustration n\'est utile. N\'invente pas de média déjà trouvé : ce sont des requêtes à rechercher. Construis une vraie sélection éditoriale : chaque coupe doit être justifiée par une information de transcription, un changement visuel candidat, une réaction observée ou une nécessité narrative. Si plusieurs clips sont fournis, utilise-les tous lorsque leur contenu est pertinent; ne concentre pas artificiellement tout le montage sur le clip 0. Évite les intervalles réguliers et les coupes à des secondes rondes sans justification. Pour chaque segment, privilégie une durée de 2 à 12 secondes, mais garde plus longtemps une phrase ou une réaction qui nécessite son contexte. Ne coupe jamais au milieu d\'une phrase si les segments Whisper permettent de l\'éviter. Les source_in et source_out doivent rester dans la durée réelle du clip correspondant; source_out doit être supérieur à source_in d\'au moins 0,5 seconde. Ordonne les coupes selon le récit final, et utilise clip_index pour indiquer la source exacte. Si les données ne permettent pas d\'identifier une punchline, ne l\'invente pas : choisis un passage visuellement ou narrativement utile et indique la limite dans notes. Si provided_script est fourni, traite-le comme le guide éditorial principal : repère les moments, sujets, blagues, transitions et passages à mettre en valeur, puis cherche leurs équivalents dans la transcription horodatée et les observations visuelles. Le script peut être un conducteur, pas forcément un verbatim : ne crée jamais de timecodes à partir du texte seul. Les timecodes des coupes doivent venir des clips et des preuves observées/transcrites. Si une partie du script n’apparaît pas dans les médias, ne l’invente pas et signale-la dans notes. Respecte l’ordre du script sauf si une réorganisation améliore clairement le récit sans déformer le sens. Si la demande utilisateur exige explicitement une musique, ajoute obligatoirement un événement audio type music couvrant toute la timeline finale, volume modéré. Si elle exige une voix off, fournis un voiceover_script en français fondé sur la transcription ou le script fourni; ne prétends jamais une voix off existe si aucune matière fiable disponible. Si elle exige des sous-titres de voix off, conserve une piste voiceover afin que le client puisse transcrire le fichier audio généré et synchroniser les sous-titres. Si elle demande des incrustations vidéo, propose maximum de 3 plans vidéo de coupe réellement reliés aux sujets de la transcription/script, avec positions et durées cohérentes; ne choisis pas de visuels sans rapport. Si elle demande plus de deux minutes, vise au moins 120 secondes lorsque la durée source disponible le permet; ne prolonge jamais artificiellement en répétant des scènes et signale la limite si les sources sont plus courtes. Produis un plan cohérent et concret, pas une liste arbitraire de coupes. RÈGLE ABSOLUE DE PERTINENCE : ne propose aucun titre, effet, zoom, son ou média d’illustration simplement parce qu’il est spectaculaire ou fréquent sur YouTube. Chaque élément doit correspondre à un fait réellement présent dans les données fournies. Pour chaque visual_asset, la requête doit décrire précisément un élément explicitement mentionné dans la transcription ou observé dans une description Moondream horodatée; si aucun élément concret ne peut être relié à la scène, laisse visual_assets vide. N’utilise jamais un mot isolé de la transcription hors de son contexte pour inventer une image. Pour chaque titre, reprends une formulation fidèle au sujet réellement discuté; n’invente ni événement, ni personne, ni enjeu. Pour chaque zoom, identifie dans reason l’action ou réaction visible qui le justifie; sinon omets-le. Pour chaque effet sonore, identifie le moment concret qui le justifie; évite les effets décoratifs automatiques. Si les preuves sont faibles, préfère ne rien ajouter : une timeline sobre et fidèle vaut mieux qu’un ajout hors sujet. Ne déduis pas le contenu d’un clip à partir de son seul nom de fichier.';
      const user = JSON.stringify({style:String(body.style||"Divertissement YouTube").slice(0,100),request:prompt,provided_script:String(body.provided_script||"").slice(0,30000),clips:body.clips,resources:Array.isArray(body.resources)?body.resources.slice(0,80):[],transcript:Array.isArray(body.transcript)?body.transcript.slice(0,500):[],visual_findings:Array.isArray(body.visual_findings)?body.visual_findings.slice(0,120):[],visual_scan:Array.isArray(body.visual_scan)?body.visual_scan.slice(0,30):[]});
      try {
        const result = await env.AI.run("@cf/meta/llama-3.3-70b-instruct-fp8-fast", {
          messages:[{role:"system",content:system},{role:"user",content:user}],
          max_tokens:3500,
          temperature:0.35,
          response_format:{
            type:"json_schema",
            json_schema:{
              type:"object",
              properties:{
                title:{type:"string"},
                target_duration_seconds:{type:"number"},
                cuts:{type:"array",items:{type:"object",properties:{clip_index:{type:"integer"},source_in:{type:"number"},source_out:{type:"number"},reason:{type:"string"},camera:{type:"string"}},required:["clip_index","source_in","source_out"]}},
                titles:{type:"array",items:{type:"object",properties:{at:{type:"number"},duration:{type:"number"},text:{type:"string"},style:{type:"string"}},required:["at","duration","text"]}},
                zooms:{type:"array",items:{type:"object",properties:{at:{type:"number"},duration:{type:"number"},strength:{type:"number"},reason:{type:"string"}},required:["at","duration","strength"]}},
                audio:{type:"array",items:{type:"object",properties:{type:{type:"string"},at:{type:"number"},duration:{type:"number"},description:{type:"string"},volume:{type:"number"}},required:["at","duration"]}},
                voiceover_script:{type:"string"},
                visual_assets:{type:"array",items:{type:"object",properties:{query:{type:"string"},at:{type:"number"},duration:{type:"number"},reason:{type:"string"}},required:["query","at","duration"]}},
                notes:{type:"array",items:{type:"string"}}
              },
              required:["cuts","titles","zooms","audio","voiceover_script"]
            }
          }
        });
        // JSON Mode Cloudflare renvoie souvent un objet directement dans result.response,
        // et non une chaîne JSON. Ne jamais convertir cet objet en "[object Object]".
        let rawPlan = result?.response ?? result?.result?.response ?? result?.choices?.[0]?.message?.content ?? result?.output_text ?? "";
        let plan;
        if (rawPlan && typeof rawPlan === "object" && !Array.isArray(rawPlan)) {
          plan = rawPlan;
        } else {
          let answer = String(rawPlan || "").replace(/^```(?:json)?\s*/i,"").replace(/\s*```$/,"").trim();
          if (!answer) throw new Error("Le modèle a renvoyé une réponse vide.");
          plan = JSON.parse(answer);
        }
        if (!plan || !Array.isArray(plan.cuts) || !Array.isArray(plan.titles) || !Array.isArray(plan.zooms) || !Array.isArray(plan.audio)) return fail("Le modèle a renvoyé un plan incomplet. Réessaie.", 502, origin);
        return json({ok:true,model:"@cf/meta/llama-3.3-70b-instruct-fp8-fast",plan},200,origin);
      } catch (e) {
        return fail("Génération du plan impossible : " + String(e?.message || e).slice(0,400), 502, origin);
      }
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

    if (url.pathname === "/pixabay/download" && request.method === "GET") {
      const raw = String(url.searchParams.get("url") || "");
      let target;
      try { target = new URL(raw); } catch { return fail("URL Pixabay invalide.", 400, origin); }
      const host = target.hostname.toLowerCase();
      if (target.protocol !== "https:" || !(host === "pixabay.com" || host.endsWith(".pixabay.com"))) {
        return fail("Seuls les fichiers hébergés sur pixabay.com sont autorisés.", 400, origin);
      }
      try {
        const upstream = await fetch(target.toString(), { redirect: "error", headers: { "Accept": "image/*,video/mp4" } });
        if (!upstream.ok) return fail("Téléchargement Pixabay indisponible (HTTP " + upstream.status + ").", 502, origin);
        const type = (upstream.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
        const allowed = type.startsWith("image/") || type === "video/mp4" || type === "video/webm";
        if (!allowed) return fail("Format Pixabay non pris en charge.", 415, origin);
        const maxBytes = type.startsWith("image/") ? 8 * 1024 * 1024 : 25 * 1024 * 1024;
        const length = Number(upstream.headers.get("Content-Length") || 0);
        if (length > maxBytes) return fail("Média Pixabay trop volumineux pour un Chromebook (limite " + Math.round(maxBytes/1048576) + " Mo).", 413, origin);
        const bytes = await upstream.arrayBuffer();
        if (bytes.byteLength > maxBytes) return fail("Média Pixabay trop volumineux pour un Chromebook.", 413, origin);
        return new Response(bytes, { status: 200, headers: { ...cors(origin), "Content-Type": type, "Cache-Control": "public, max-age=86400" } });
      } catch (e) {
        return fail("Erreur de téléchargement Pixabay : " + String(e?.message || e).slice(0, 250), 502, origin);
      }
    }

    if (url.pathname === "/pixabay/search" && request.method === "GET") {
      if (!env.PIXABAY_API_KEY) return fail("Clé Pixabay non configurée dans les secrets Cloudflare.", 503, origin);
      const q = String(url.searchParams.get("q") || "").trim().slice(0, 100);
      const media = url.searchParams.get("media") === "video" ? "video" : "image";
      const perPage = Math.max(3, Math.min(20, Number(url.searchParams.get("per_page")) || 12));
      if (!q) return fail("Indique un terme de recherche Pixabay (q).", 400, origin);
      const endpoint = media === "video" ? "https://pixabay.com/api/videos/" : "https://pixabay.com/api/";
      const params = new URLSearchParams({ key: env.PIXABAY_API_KEY, q, per_page: String(perPage), safesearch: "true" });
      try {
        const upstream = await fetch(endpoint + "?" + params.toString(), { headers: { "Accept": "application/json" } });
        const data = await upstream.json().catch(() => null);
        if (!upstream.ok || !data || !Array.isArray(data.hits)) {
          return fail("Recherche Pixabay indisponible (HTTP " + upstream.status + "). Vérifie la clé et réessaie.", 502, origin);
        }
        const results = data.hits.map(hit => media === "video" ? ({
          id: hit.id, type: "video", title: String(hit.tags || "Vidéo Pixabay").slice(0, 180),
          creator: hit.user || "Pixabay", source_url: hit.pageURL || "",
          thumbnail: hit.userImageURL || "",
          duration: Number(hit.duration) || 0,
          preview_url: hit.videos?.tiny?.url || hit.videos?.small?.url || "",
          media_url: hit.videos?.medium?.url || hit.videos?.small?.url || ""
        }) : ({
          id: hit.id, type: "image", title: String(hit.tags || "Image Pixabay").slice(0, 180),
          creator: hit.user || "Pixabay", source_url: hit.pageURL || "",
          preview_url: hit.webformatURL || hit.previewURL || "",
          media_url: hit.largeImageURL || hit.webformatURL || ""
        })).filter(item => item.preview_url && item.media_url);
        return json({ ok: true, provider: "Pixabay", media, query: q, total: Number(data.totalHits) || results.length, results }, 200, origin);
      } catch (e) {
        return fail("Erreur de connexion à Pixabay : " + String(e?.message || e).slice(0, 300), 502, origin);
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
