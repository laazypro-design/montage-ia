# Relais IA MONTAGE AI — Cloudflare Workers

Ce Worker protège la clé ElevenLabs côté serveur et utilise Workers AI pour Whisper et l'analyse visuelle Moondream. Aucune clé Gemini ni Pexels n'est nécessaire.

## 1. Créer le Worker (offre gratuite uniquement)
1. Ouvre https://dash.cloudflare.com/ puis **Workers & Pages**.
2. **Create application** → **Create Worker**.
3. Nom : `montage-ai-api`.
4. Ouvre **Edit code**, remplace le contenu par celui de `worker.js`, puis **Deploy**.
5. Dans **Settings → Variables and Secrets**, ajoute un secret :
   - `ELEVENLABS_API_KEY` : ta clé API ElevenLabs.
   Colle les clés uniquement dans le formulaire secret Cloudflare, jamais dans le chat ou GitHub.
6. Dans **Settings → Bindings → Add → Workers AI**, choisis le nom de variable `AI`, puis sauvegarde et redéploie.
7. Laisse le compte sur **Workers Free**. Ne clique pas sur Upgrade, Workers Paid ou Add payment method.

## 2. Vérifier
Ouvre l'URL de ton Worker suivie de `/health`. Les services configurés doivent apparaître à `true`.
Le Worker refuse les autres origines et limite les transcriptions à 20 Mo.

## 3. Routes prévues
- `GET /health` — état des connexions (sans exposer les clés).
- `POST /elevenlabs/tts` — JSON `{"text":"...","voice_id":"JBFqnCBsd6RMkjVDRZzb"}`, retourne un MP3.
- `POST /whisper/transcribe` — multipart/form-data avec le champ `file`, retourne le texte Whisper.
- `POST /vision/analyze` — multipart/form-data avec `file` (image, 5 Mo max) et `question` facultatif ; retourne une description Moondream 3.1.

## Mettre à jour un Worker déjà existant
Pour conserver les secrets déjà configurés, ne supprime pas le Worker et ne remplace pas ses paramètres de liaison. Ouvre son éditeur de code, remplace le code par le contenu de `worker.js`, puis déploie. Vérifie que le binding Workers AI nommé `AI` et le secret `ELEVENLABS_API_KEY` sont toujours présents après le déploiement. L'offre Free suffit pour les tests dans la limite de ses quotas.

## Quotas et sécurité
- Workers Free limite les requêtes et le CPU ; les limites gratuites s'arrêtent en cas de dépassement.
- Workers AI dispose d'un quota gratuit journalier ; au-delà, les opérations échouent sur le plan Free. Vérifie le compteur Workers AI avant les essais.
- ElevenLabs applique ses propres quotas/conditions. Ce Worker ne peut pas garantir que leurs offres restent gratuites.
- Ne passe pas le compte en Paid et n'ajoute aucun moyen de paiement.
- Les fichiers audio envoyés à Whisper sont transmis à Cloudflare pour transcription.


## Connexion Google (première étape)
Le Worker prend maintenant en charge le début de l'authentification Google.
1. Dans Google Cloud → Google Auth Platform → Clients → ton client Web.
2. Dans **Authorized redirect URIs**, ajoute exactement :
   `https://montage-ai-api.laazy-pro.workers.dev/auth/google/callback`
3. Vérifie que le secret `GOOGLE_CLIENT_SECRET` existe dans le Worker.
4. Déploie le contenu actuel de `cloudflare/worker.js` dans le Worker existant en conservant le binding Workers AI nommé `AI` et les secrets déjà présents (`ELEVENLABS_API_KEY`, `GOOGLE_CLIENT_SECRET`).
5. La connexion Google est une première session temporaire (24 h) : elle identifie l'utilisateur, mais ne synchronise pas encore les projets entre appareils. La base de données et le partage collaboratif restent à construire.


## Comptes par e-mail (D1)
La base D1 gratuite `montage-ai-users` a été créée dans la région Europe et sa table `users` est initialisée.
Dans Cloudflare → Worker `montage-ai-api` → **Settings → Bindings → Add → D1 database** :
- Variable name : `DB`
- Database : `montage-ai-users`
Enregistre le binding, puis déploie le Worker avec le contenu actuel de `cloudflare/worker.js`. Conserve aussi le binding AI et les secrets `ELEVENLABS_API_KEY` et `GOOGLE_CLIENT_SECRET`.
Les routes `POST /auth/register` et `POST /auth/login` créent et vérifient les comptes. Les mots de passe sont dérivés avec PBKDF2-SHA-256 (150 000 itérations) et un sel aléatoire ; ils ne sont pas stockés en clair. Les sessions durent 24 heures.
