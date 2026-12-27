# AUDIT ET ÉTAT TECHNIQUE — MONTAGE AI

Dernière vérification : 27 décembre 2026  
Commit audité : `df2346b36319efd98b39f5c67ffb1a379d5be292`  
Branche de sauvegarde avant corrections : `audit/pre-fix-2026-12-27`

## Architecture observée

- Application statique Vite / GitHub Pages.
- Client JavaScript : `src/main.js`, logique de timeline dans `src/timeline.js`, filtre de pertinence dans `src/evidence.js`.
- Rendu vidéo local : FFmpeg.wasm, mono-thread, dans le navigateur.
- Worker Cloudflare : authentification, Workers AI (Llama pour le plan, Moondream pour images clés, Whisper pour audio), ElevenLabs TTS, Pixabay.
- IndexedDB conserve localement les projets et les fichiers.
- D1 conserve les comptes e-mail.
- GitHub Actions exécute tests, compilation et déploiement.

## Corrections appliquées pendant l'audit

1. Parcours manuel de génération du plan : définition du script facultatif et des observations visuelles locales dans le bon scope.
2. Filtre Pixabay : normalisation Unicode et découpage des mots corrigés, déplacés dans `src/evidence.js`, avec tests dédiés.
3. Import manuel Pixabay : téléchargement relayé par le Worker plutôt que directement depuis le CDN.
4. Import vidéo refusé (>150 Mo) : révocation de l'URL objet avant le rejet.
5. Sauvegarde de projet : persistance des incrustations, transcriptions, observations, prompt, script et style ; restauration correspondante.
6. IndexedDB : fermeture des connexions après transaction et changement de version.
7. API Worker : les routes TTS, plan IA, vision, Pixabay et Whisper exigent désormais une session valide.
8. Validation JWT : rejet des tokens malformés, en-têtes non HS256, payloads invalides et exceptions de décodage.
9. API Worker : limites de taille des requêtes déclarées pour les routes de traitement.
10. CI : vérification syntaxique du Worker, test du contrat DOM, tests du filtre de pertinence et tests des routes Worker authentifiées.
11. README et état technique actualisés.

## Résultats des vérifications

- **13 tests automatisés réussis, 0 échec.**
- `node --check cloudflare/worker.js` réussi.
- Compilation Vite réussie.
- Vérification des identifiants DOM référencés : réussie.
- Déploiement GitHub Pages réussi pour le commit audité.
- Déploiement Cloudflare Worker réussi ; bindings AI et D1 et secrets ElevenLabs, Google et Pixabay conservés.

Workflow : https://github.com/laazypro-design/montage-ia/actions/runs/52155346913

## Limites / risques encore ouverts

- Pas de test de bout en bout avec fichiers vidéo représentatifs dans ChromeOS/Chromebook 4 Go.
- Pas de mesure automatisée du son dans un MP4 final (présence, RMS, durée, mixage musique/voix) ; le graphe FFmpeg doit être validé avec un vrai média.
- Pas de test navigateur réel des parcours Google OAuth, e-mail, import Pixabay, Whisper, Moondream et ElevenLabs après protection des routes.
- Pas de limitation de débit ni de quota journalier par utilisateur sur les routes Worker. La session bloque les appels anonymes, mais un compte peut encore épuiser les quotas.
- Pas de vérification d'adresse e-mail à l'inscription ni de procédure de réinitialisation de mot de passe.
- OAuth Google n'utilise pas PKCE/nonce ; l'état OAuth est vérifié par cookie. Une revue OAuth approfondie reste nécessaire.
- Les sessions sont stockées dans sessionStorage et accessibles au JavaScript de la page en cas de XSS.
- Les mots de passe PBKDF2 utilisent 150 000 itérations ; une limitation des tentatives de connexion reste nécessaire.
- Le dépôt ne contient pas de lockfile npm ; les installations ne sont donc pas totalement reproductibles.
- Les tests actuels ne couvrent pas les graphes FFmpeg, les codecs, IndexedDB dans un navigateur réel, ni les appels réels aux fournisseurs.
- Le scan vidéo observe les images présentées par le navigateur, pas toutes les images encodées. Moondream ne fait qu'une analyse de quelques images clés.
- Les fichiers vidéo sont entièrement chargés dans FFmpeg.wasm ; les limites de taille ne garantissent pas la mémoire disponible.
- Les quotas gratuits Cloudflare/ElevenLabs peuvent bloquer des traitements.

## Évaluation

Les bugs accessibles au travers du dépôt ont été corrigés et les contrôles automatisés passent. Le projet est compilable et déployé, mais il ne peut pas encore être qualifié de production-ready : les tests réels de rendu, la limitation de débit, les contrôles de sécurité OAuth et les essais sur Chromebook restent nécessaires.
