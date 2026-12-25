# ÉTAT DU PROJET — MONTAGE AI

Dernière mise à jour : 2026-12-25

## Architecture actuelle
- Application web statique hébergée par GitHub Pages.
- Traitement vidéo actuel : FFmpeg.wasm dans le navigateur, sur l'appareil.
- Aucun serveur de rendu cloud n'est connecté à cette version.
- Aucun rush vidéo n'est envoyé à GitHub ou à un serveur MONTAGE AI.
- Chromebook cible : ASUS, 4 Go de RAM ; traitement mono-thread.

## Fonctionnalités présentes dans le code
- Interface française responsive.
- Import local par sélecteur ou glisser-déposer.
- Formats d'entrée annoncés : MP4, MOV, WEBM, MKV (compatibilité réelle selon les codecs).
- Limite de fichier : 150 Mo ; recommandation pratique : moins de 100 Mo, court et 720p.
- Détection des silences audio et conservation des segments actifs.
- Gestion prévue des vidéos sans piste audio.
- Sortie MP4 H.264, audio AAC si piste audio présente.
- Formats de sortie 16:9, 9:16 et dimensions d'origine.
- Prévisualisation et téléchargement.
- Nettoyage des fichiers temporaires FFmpeg et des écouteurs de progression/log.
- Graphe FFmpeg utilisant split/asplit pour alimenter les filtres de chaque segment.

## Analyse visuelle Moondream — code ajouté, déploiement Worker restant
- L'interface contient un panneau d'analyse d'image dans l'espace IA ; il sélectionne les images importées dans la bibliothèque.
- Le navigateur envoie l'image et la question au endpoint `/vision/analyze` du Worker.
- Le Worker appelle `@cf/moondream/moondream3.1-9B-A2B` via le binding Workers AI `AI` ; limite d'image définie à 5 Mo.
- La route est ajoutée au code source `cloudflare/worker.js`, et la documentation de mise à jour est dans `cloudflare/CONFIGURATION.md`.
- Important : le Worker actuellement déployé n'a pas encore reçu cette nouvelle version. Le déploiement via API n'a pas été effectué afin de ne pas écraser le secret ElevenLabs existant ; la mise à jour doit être faite dans l'éditeur Cloudflare en conservant les bindings et secrets.

## Vérifications automatisées
- GitHub Actions : build réussi pour le commit `5dad143683ae28fa967123708a1528649162e90f`.
- GitHub Actions : build ET déploiement réussis pour le commit `d0787a884f0734dbe38b42279d2aeb09ac796e3a`.
- Le workflow a terminé les étapes configure-pages, upload-pages-artifact et deploy-pages sans erreur.
- Ces vérifications prouvent la compilation et le déploiement du site, pas le rendu d'une vidéo réelle.

## Limites / validations encore nécessaires
- L'analyse Moondream n'est pas encore opérationnelle sur le site public tant que la nouvelle version du Worker n'est pas déployée.
- Aucun essai réel d'analyse photo n'a encore été effectué sur le Worker déployé.
- Aucun test de rendu vidéo réel dans ChromeOS ou sur le Chromebook physique n'a été exécuté.
- Le comportement dépend des codecs du fichier, de la RAM disponible et des limites du navigateur.
- FFmpeg.wasm est lent et gourmand en mémoire ; les vidéos longues/4K risquent d'échouer.
- Le pourcentage de progression fourni par FFmpeg reste indicatif.
- Le format 16:9 / 9:16 ajoute des bandes de remplissage ; pas de recadrage intelligent.
- Les pauses sont détectées au volume sonore : bruit de fond et musique peuvent réduire la précision.
- Le premier chargement du moteur nécessite Internet.
- Les vidéos sans audio sont exportées sans piste audio.

## Choix produit demandés
- Ambition : éditeur plus complet, en plusieurs livraisons vérifiables.
- IA : mixte, fonctions locales gratuites par défaut et services externes facultatifs.
- Traitement souhaité : cloud.
- Design : refonte autorisée.
- Autorisation : modifications et publications gratuites autorisées sans validation à chaque commit.

## Écart important à résoudre
Le choix « cloud » n'est pas encore implémenté. GitHub Pages ne réalise que l'hébergement statique ; il ne fournit pas de calcul vidéo pour les visiteurs. Aucun service cloud tiers ne sera activé ni aucune vidéo transmise sans choix explicite, vérification des conditions et information claire sur les quotas/coûts.

## Prochaines priorités
1. Faire valider les parcours vidéo avec des fichiers de test courts et divers.
2. Améliorer les outils de montage et l'interface sans dépasser les capacités Chromebook.
3. Étudier une architecture cloud réellement gratuite/à quota gratuit et ses limites ; ne pas promettre du gratuit illimité.
4. Ajouter les options IA externes seulement comme fonctions facultatives, avec gestion sécurisée des clés et consentement explicite.
