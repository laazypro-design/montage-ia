# MONTAGE AI

Éditeur vidéo web en français. L'application est hébergée sur GitHub Pages ; le rendu vidéo est effectué localement dans le navigateur avec FFmpeg.wasm.

- Application : https://laazypro-design.github.io/montage-ia/
- Dépôt : https://github.com/laazypro-design/montage-ia
- Worker API : https://montage-ai-api.laazy-pro.workers.dev

## Architecture

- **Interface** : `index.html`, `src/style.css`.
- **Éditeur et orchestration** : `src/main.js`.
- **Règles de timeline** : `src/timeline.js`.
- **Filtre de pertinence des médias** : `src/evidence.js`.
- **API Cloudflare** : `cloudflare/worker.js`.
- **Rendu** : FFmpeg WebAssembly dans Chrome ; les fichiers vidéo principaux restent sur l'appareil.
- **IA** : Workers AI pour le plan de montage, Whisper pour les transcriptions, Moondream pour l'analyse de quelques images clés, ElevenLabs pour la synthèse vocale.
- **Médias complémentaires** : recherche Pixabay via le Worker.
- **Comptes** : Google OAuth ou e-mail/mot de passe ; les projets sont stockés localement dans IndexedDB.

## Fonctionnalités présentes dans le code

- Import local, glisser-déposer, découpage et ordre des clips.
- Détection des silences et assemblage MP4 H.264/AAC.
- Formats 16:9, 9:16, carré et original.
- Titres, zooms, pistes audio, incrustations d'images et de vidéos.
- Génération d'un plan IA à partir d'une demande, d'une transcription et d'un script fourni.
- Pipeline automatique : analyse des images présentées par le navigateur, transcription par blocs, plan IA, recherches Pixabay, voix off ElevenLabs si demandée et disponible, sous-titres basés sur Whisper, puis export.
- Sauvegarde locale des médias et paramètres de projet.

## Limites importantes

- Le navigateur ne garantit pas de décoder chaque image encodée : le scan analyse les images présentées pendant la lecture et signale les images sautées. Moondream ne décrit qu'un petit nombre d'images clés ; ce n'est pas une compréhension sémantique de chaque image.
- FFmpeg.wasm est gourmand en mémoire. La limite d'import de 150 Mo par vidéo et 450 Mo au total n'est pas une garantie de rendu sur un appareil avec 4 Go de RAM. Commencer par des vidéos courtes, 480p ou 720p.
- Les codecs et conteneurs réellement lisibles dépendent du fichier et du navigateur.
- La musique synthétique locale est une boucle générée par oscillateurs, pas une composition musicale IA de qualité studio.
- Les appels Cloudflare Workers AI et ElevenLabs sont soumis à des quotas et peuvent échouer. Aucun service payant ni paiement ne doit être activé sans accord explicite.
- La génération d'un plan et la compilation du site ne prouvent pas qu'un export MP4 complet a été validé sur le Chromebook cible.
- Les projets IndexedDB sont locaux à ce navigateur et ne sont pas synchronisés entre appareils ou comptes.
- Le Worker protège désormais les routes de traitement par session, mais un système de limitation de débit et de quotas par utilisateur reste à mettre en place.

## Développement et tests

```bash
npm install
npm test
npm run build
```

Le test CI vérifie la syntaxe du Worker et exécute les tests unitaires de logique de timeline et de pertinence des illustrations. Il ne remplace pas un test de bout en bout avec fichiers vidéo réels dans ChromeOS.

## Confidentialité

Les vidéos principales sont traitées dans le navigateur. Les extraits audio envoyés à Whisper, les images envoyées à Moondream, les prompts et les métadonnées sont transmis à Cloudflare pour les fonctions IA. Le texte de voix off est envoyé à ElevenLabs. Les recherches Pixabay passent par le Worker. Ne jamais placer de secret API dans le dépôt public ou dans le navigateur.
