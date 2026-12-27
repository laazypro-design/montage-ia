# Rapport d'audit technique — MONTAGE AI

Date : 27 décembre 2026  
Dépôt : `laazypro-design/montage-ia`  
Périmètre : tous les fichiers suivis visibles dans l'arbre Git du dépôt, Worker Cloudflare et workflow GitHub Actions.  
Sauvegarde : branche `audit/pre-fix-2026-12-27`, créée avant les corrections.

## 1. Synthèse

L'application est une SPA Vite hébergée sur GitHub Pages. Le montage MP4 s'effectue dans le navigateur via FFmpeg.wasm. Le Worker Cloudflare assure l'authentification, les appels Workers AI, Whisper, Moondream, ElevenLabs et Pixabay. Les projets sont conservés dans IndexedDB ; les comptes e-mail utilisent D1.

**Bilan de l'audit :**
- 9 problèmes de code/fonctionnement/sécurité confirmés corrigés.
- 1 défaut documentaire confirmé corrigé.
- 13 tests automatisés réussis après corrections.
- Syntaxe du Worker, compilation Vite et déploiement GitHub Pages validés.
- Worker Cloudflare redéployé avec ses bindings et secrets préservés.
- Aucun test de rendu vidéo réel n'a été exécuté sur le Chromebook : le projet n'est donc pas déclaré entièrement validé en conditions d'utilisation.

## 2. Problèmes confirmés et corrections

### BUG-01 — Génération manuelle du plan : variables hors scope

- **Gravité : élevée**
- **Fichier :** `src/main.js`, gestionnaire `$('ask-gemini').onclick`.
- **Cause :** le gestionnaire utilisait `providedScript` et `localVisualScans`, déclarés uniquement dans le gestionnaire du montage automatique.
- **Reproduction :** ouvrir l'assistant, importer une vidéo, saisir une demande et cliquer « Générer mon plan de montage avec l'IA ».
- **Symptôme :** exception JavaScript `ReferenceError` avant la requête Worker.
- **Correction :** déclarer le script fourni dans ce gestionnaire et initialiser son tableau d'observations local.
- **Vérification :** compilation Vite et tests CI réussis ; le clic réel dans un navigateur n'a pas été simulé.

### BUG-02 — Filtre de pertinence Pixabay incorrect

- **Gravité : élevée**
- **Fichiers :** `src/main.js`, nouveau `src/evidence.js`, `tests/timeline.test.js`.
- **Cause :** expressions régulières doublement échappées : la normalisation des accents et la séparation des mots ne faisaient pas le travail attendu.
- **Reproduction :** demander une illustration liée à un mot de la transcription et comparer la requête avec les mots du contexte.
- **Symptôme :** presque toutes les requêtes étaient rejetées, ou la comparaison ne correspondait pas à une comparaison de mots.
- **Correction :** normalisation Unicode NFD, retrait des diacritiques, séparation correcte des tokens, filtre isolé dans un module testable.
- **Vérification :** tests accentuation, correspondance et rejet hors sujet réussis.

### BUG-03 — Routes Worker consommant des quotas accessibles sans session

- **Gravité : élevée (sécurité / disponibilité / consommation de quotas)**
- **Fichier :** `cloudflare/worker.js`.
- **Cause :** CORS était utilisé comme protection, alors qu'il ne constitue pas un mécanisme d'authentification et n'empêche pas les appels serveur-à-serveur.
- **Reproduction avant correction :** appeler directement les routes TTS, plan IA, vision, Pixabay ou Whisper sans jeton de session.
- **Risque :** consommation non autorisée du quota Workers AI, de l'API ElevenLabs et de la clé Pixabay.
- **Correction :** contrôle d'un jeton Bearer signé pour les routes de traitement ; vérification stricte de l'algorithme, du sujet, de l'expiration et du format JWT ; rejet des jetons malformés.
- **Vérification :** tests Worker : six routes rejettent les appels anonymes ; un jeton valide passe le contrôle et atteint le contrôle du binding AI. Test réel avec compte utilisateur non exécuté.

### BUG-04 — Import Pixabay manuel contournant le relais Worker

- **Gravité : moyenne**
- **Fichier :** `src/main.js`.
- **Cause :** l'import manuel téléchargeait directement `item.media_url`, alors qu'un relais Worker avec contrôle d'hôte et de type était déjà disponible.
- **Reproduction :** rechercher un média Pixabay puis cliquer « Importer dans ma bibliothèque ».
- **Symptôme possible :** échec CORS ou différence de comportement par rapport au téléchargement automatique.
- **Correction :** téléchargement par la route Worker `/pixabay/download`, désormais authentifiée et limitée.
- **Vérification :** compilation et tests de contrat ; pas de téléchargement CDN réel effectué pendant l'audit.

### BUG-05 — Sauvegarde de projet incomplète

- **Gravité : moyenne**
- **Fichier :** `src/main.js`, `projectSnapshot()` et `loadProject()`.
- **Cause :** les incrustations automatiques, transcriptions, observations visuelles, prompt, script et style n'étaient pas tous sérialisés.
- **Reproduction :** créer un projet avec incrustations ou script, enregistrer, recharger le projet.
- **Symptôme :** perte de contexte éditorial ou de références aux incrustations après rechargement.
- **Correction :** sauvegarde/restauration de ces éléments ; incrustations rétablies avec leurs index de ressources.
- **Vérification :** cohérence statique des champs vérifiée ; test IndexedDB dans un navigateur non exécuté.

### BUG-06 — Connexions IndexedDB non fermées

- **Gravité : faible à moyenne (stabilité / ressources)**
- **Fichier :** `src/main.js`, `openProjectDB()` et `projectDB()`.
- **Cause :** chaque opération ouvrait une connexion et ne la fermait pas après transaction.
- **Reproduction :** répéter sauvegardes, ouvertures et suppressions de projets pendant une longue session.
- **Risque :** connexions conservées inutilement et blocages lors de migrations de version.
- **Correction :** fermeture après complétion/échec de transaction et sur `versionchange`.
- **Vérification :** code relu et compilation réussie ; test de stress IndexedDB non exécuté.

### BUG-07 — URL objet non libérée pour un fichier trop volumineux

- **Gravité : faible**
- **Fichier :** `src/main.js`, `addFiles()`.
- **Cause :** une URL objet était créée avant le contrôle de taille, puis le flux faisait `continue` sans la révoquer dans le cas supérieur à 150 Mo.
- **Reproduction :** tenter d'importer une vidéo de plus de 150 Mo.
- **Risque :** rétention inutile d'une référence locale.
- **Correction :** `URL.revokeObjectURL(url)` avant le rejet.
- **Vérification :** correction incluse dans la compilation ; pas de profilage mémoire navigateur.

### BUG-08 — Validation JWT fragile

- **Gravité : moyenne**
- **Fichier :** `cloudflare/worker.js`, `verifySession()`.
- **Cause :** un JWT malformé pouvait provoquer une exception de décodage/parsing ; l'en-tête et la structure du payload n'étaient pas validés strictement.
- **Reproduction :** envoyer un jeton tronqué ou un payload non JSON à `/auth/me` ou une route protégée.
- **Risque :** réponse 500 au lieu d'un refus contrôlé.
- **Correction :** validation du format, HS256/JWT, `sub`, `exp`, taille maximale et traitement défensif des erreurs.
- **Vérification :** tests de routes protégées et de jeton valide réussis.

### BUG-09 — Absence de plafond de taille déclaré sur les requêtes Worker

- **Gravité : moyenne (résilience / déni de service par requêtes volumineuses)**
- **Fichier :** `cloudflare/worker.js`.
- **Cause :** les routes analysaient le corps avant de disposer d'une limite globale de taille déclarée.
- **Correction :** plafonds de Content-Length adaptés aux routes TTS, plan IA, vision, Whisper et Pixabay ; les contrôles métier de taille de fichier restent en place.
- **Limite :** un client qui omet ou falsifie Content-Length n'est pas entièrement protégé par ce seul contrôle ; les limites de fichier après parsing et les quotas restent indispensables.
- **Vérification :** syntaxe Worker validée ; cas limites de streaming non testés.

### BUG-10 — Documentation en contradiction avec le code courant

- **Gravité : faible**
- **Fichiers :** `README.md`, `ETAT.md`.
- **Cause :** ces documents décrivaient une version ancienne, disaient que l'IA et l'authentification n'étaient pas présentes et omettaient les limites réelles.
- **Correction :** documentation réécrite pour correspondre à l'architecture et aux limitations observées.
- **Vérification :** lecture croisée des fichiers et du code.

## 3. Améliorations de tests

Le pipeline `npm test` vérifie maintenant :
- syntaxe du Worker avec `node --check` ;
- six tests existants de logique de timeline ;
- normalisation et correspondance de preuves textuelles ;
- cohérence entre les identifiants DOM référencés et `index.html` ;
- refus des six routes Worker protégées sans session ;
- acceptation d'un jeton Bearer valide ;
- disponibilité de la route `/health` sans exposition de secrets.

Résultat CI observé : **13 tests, 13 réussis, 0 échoué**.

La compilation Vite a réussi et GitHub Pages a confirmé le déploiement du commit audité.

## 4. Risques restants — non corrigés

| Gravité | Élément | Pourquoi non corrigé dans cet audit |
|---|---|---|
| Élevée | Pas de limitation de débit / quota par utilisateur | Nécessite une stratégie de stockage et de quotas fiable, idéalement D1/Cloudflare, à définir sans risquer de bloquer les utilisateurs légitimes. L'authentification seule n'empêche pas la création de comptes multiples. |
| Moyenne | Pas de vérification e-mail ni de récupération de mot de passe | Nécessite un flux de validation et d'envoi d'e-mail sécurisé. |
| Moyenne | OAuth Google sans PKCE/nonce | Demande une revue complète du flux OAuth et des tests avec le fournisseur réel. |
| Moyenne | Pas de lockfile npm | Les dépendances transitives ne sont pas figées ; un lockfile doit être généré et vérifié dans un environnement Node reproductible. |
| Élevée | Aucun export MP4 de bout en bout validé sur Chromebook | Il faut des médias de test et un navigateur ChromeOS réel. Le dépôt seul ne permet pas de confirmer le son, les sous-titres, les incrustations, les codecs et la mémoire du matériel cible. |
| Moyenne | FFmpeg.wasm charge les sources en mémoire | La limite de taille actuelle ne garantit pas la mémoire disponible ; le rendu peut échouer sur des vidéos longues ou lourdes. |
| Moyenne | Analyse visuelle non exhaustive sémantiquement | Le navigateur peut sauter des images ; Moondream ne décrit qu'un nombre limité d'images clés. Le scan local ne signifie pas que chaque image encodée est comprise par l'IA. |
| Moyenne | Pas de tests de navigateur pour IndexedDB, OAuth et fournisseurs externes | Aucun environnement Playwright/browser réel n'est configuré dans le dépôt. |

## 5. Périmètre non vérifié

- Connexion réelle Google et e-mail avec les comptes de production.
- Quotas et réponses réelles Workers AI, Whisper, Moondream et ElevenLabs.
- Import réel depuis Pixabay et respect complet des licences pour chaque média.
- Export MP4 avec piste musicale audible, voix off, sous-titres synchronisés et incrustations vidéo.
- Performances sur ASUS Chromebook 4 Go, y compris les scénarios mémoire insuffisante et onglet suspendu.
- Persistance IndexedDB après fermeture/redémarrage du navigateur et quota de stockage saturé.
- Révocation de session, abus par comptes multiples et attaques de force brute.

## 6. Évaluation finale

Les défauts identifiés dans le code accessible et pouvant être corrigés sans accès au matériel ou aux comptes de production ont été corrigés. Les contrôles automatisés et le déploiement passent.

**État : stable au niveau compilation/tests, mais validation fonctionnelle réelle encore partielle.** Il serait incorrect de déclarer l'application prête pour une utilisation intensive ou production sans les essais de rendu vidéo, de sécurité OAuth et de limitation de débit listés ci-dessus.
