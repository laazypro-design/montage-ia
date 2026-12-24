# MONTAGE AI

MONTAGE AI est une application web de montage vidéo. La version actuellement publiée utilise FFmpeg.wasm directement dans le navigateur.

## Ouvrir le projet
- Dépôt : https://github.com/laazypro-design/montage-ia
- Site GitHub Pages : https://laazypro-design.github.io/montage-ia/
- Vérifications de publication : https://github.com/laazypro-design/montage-ia/actions

## Fonctions présentes
- Import vidéo depuis l'appareil.
- Détection et coupe automatique des silences audio.
- Export MP4 H.264 avec audio AAC lorsque la vidéo possède une piste audio.
- Formats 16:9, 9:16 et original.
- Aperçu et téléchargement du résultat.

## Utilisation
1. Ouvrir le site dans Chrome.
2. Importer une vidéo courte.
3. Choisir le format et les réglages de détection des silences.
4. Lancer le montage et garder l'onglet ouvert.
5. Télécharger le MP4 généré.

Le moteur FFmpeg WebAssembly doit être téléchargé lors de son premier chargement. Une connexion Internet est donc nécessaire au démarrage.

## Chromebook avec 4 Go de RAM
Commencer avec une vidéo courte, en 720p, idéalement inférieure à 100 Mo. La limite actuelle dans l'interface est de 150 Mo, mais elle ne garantit pas que chaque fichier de cette taille pourra être traité. FFmpeg.wasm consomme beaucoup de mémoire et peut être lent.

Les formats annoncés ne garantissent pas la prise en charge de tous les codecs contenus dans les fichiers MOV, MKV, MP4 ou WEBM.

## Confidentialité et architecture
Dans cette version, les vidéos sont traitées dans le navigateur et ne sont pas téléversées dans le dépôt GitHub. GitHub Pages héberge seulement les fichiers de l'application.

**Le traitement cloud n'est pas encore disponible.** Un hébergement statique GitHub Pages ne constitue pas un serveur de calcul vidéo. Le passage au cloud demandera un service séparé, dont les quotas, coûts éventuels, conditions de conservation et règles de confidentialité devront être vérifiés. Aucun service payant ni transfert vidéo à un tiers ne sera activé sans consentement explicite.

## IA
La version actuelle ne propose pas encore d'analyse IA de contenu, de sous-titres IA, de voix off IA ou d'analyse de références vidéo. Ces fonctions seront ajoutées progressivement. Les services externes resteront facultatifs ; aucune clé API ne doit être publiée dans le dépôt public.

## Tests
Le workflow GitHub Actions a validé la compilation et le déploiement du site pour le commit `d0787a884f0734dbe38b42279d2aeb09ac796e3a`. Cela ne remplace pas un test de montage vidéo réel dans ChromeOS. Le rendu sur le Chromebook cible reste à valider avec des vidéos d'essai.
