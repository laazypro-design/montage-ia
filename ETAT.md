# AUDIT ET ÉTAT TECHNIQUE — MONTAGE AI

Dernière vérification du dépôt : 27 décembre 2026  
Branche de travail : `main`  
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

1. Déclaration de variables manquantes dans le parcours manuel de génération du plan : ajout du script facultatif et d'une liste locale d'observations visuelles vide dans ce parcours.
2. Filtre de pertinence Pixabay : extraction des mots français avec normalisation Unicode corrigée, déplacée dans `src/evidence.js`, avec tests dédiés.
3. Import manuel Pixabay : téléchargement relayé par le Worker plutôt que directement depuis l'URL CDN, pour respecter la restriction de domaine et éviter les erreurs CORS.
4. Import vidéo refusé (>150 Mo) : révocation de l'URL objet créée avant le rejet.
5. Sauvegarde de projet : ajout des incrustations, transcriptions, observations visuelles, prompt, script et style ; restauration correspondante.
6. IndexedDB : fermeture de la connexion après transaction et fermeture lors d'un changement de version.
7. API Worker : les routes de TTS, plan IA, vision, Pixabay et Whisper exigent désormais une session valide.
8. Validation JWT : rejet des tokens malformés, en-têtes non HS256, payloads invalides et exceptions de décodage.
9. CI : ajout d'une vérification de syntaxe Node du Worker avant les tests unitaires.
10. Documentation README actualisée pour décrire les fonctionnalités et limites présentes.

## Tests automatisés

Le dépôt contient des tests unitaires de logique de timeline et de filtre de pertinence. Le workflow GitHub Actions vérifie également la syntaxe du Worker, lance les tests et construit le site.

**À confirmer après le dernier commit :** résultat complet du workflow Actions (tests, build et déploiement).

## Limites / risques encore ouverts

- Pas de test de bout en bout avec fichiers vidéo représentatifs dans ChromeOS/Chromebook 4 Go.
- Pas de vérification audio instrumentée du MP4 final (présence, niveau RMS, durée de musique/voix) ; le mixage FFmpeg doit être testé avec un fichier réel.
- Pas de test navigateur réel des parcours Google OAuth, e-mail, import Pixabay, Whisper, Moondream et ElevenLabs après protection des routes.
- Pas de limitation de débit / quota par utilisateur sur les routes Worker. La session limite les appels anonymes, mais un compte peut encore consommer les quotas.
- Pas de vérification d'adresse e-mail à l'inscription, ni de procédure de réinitialisation de mot de passe.
- OAuth Google n'utilise pas PKCE/nonce ; l'état OAuth est vérifié par cookie. Une revue de sécurité OAuth approfondie reste nécessaire.
- Les sessions sont stockées dans sessionStorage ; elles restent accessibles au JavaScript de la page en cas de XSS.
- Les mots de passe PBKDF2 utilisent 150 000 itérations ; une politique de limitation de tentatives de connexion reste nécessaire.
- Le dépôt ne contient pas de lockfile npm ; les installations ne sont donc pas totalement reproductibles.
- Les tests actuels ne couvrent pas les graphes FFmpeg, les formats/codec, les projets IndexedDB, les routes API ni l'authentification.
- Le scan vidéo observe les images présentées par le navigateur, pas toutes les images encodées. Moondream ne fait qu'une analyse de quelques images clés.
- Les fichiers vidéo sont entièrement chargés dans la mémoire FFmpeg.wasm ; le seuil de taille ne garantit pas la disponibilité mémoire.
- Les limites de quotas gratuites Cloudflare/ElevenLabs peuvent bloquer des traitements.

## Évaluation provisoire

L'application possède une architecture fonctionnelle identifiable et les principaux services sont câblés, mais la qualité ne peut pas être qualifiée de production-ready tant que les tests de rendu réel, la limitation de débit, les tests de sécurité OAuth et les tests de bout en bout ne sont pas réalisés.
