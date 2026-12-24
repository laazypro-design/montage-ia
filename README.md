# MONTAGE AI — version navigateur gratuite (Étape 1)

Cette variante est une application statique publiée sur GitHub Pages. Le montage vidéo se fait dans le navigateur grâce à FFmpeg.wasm : aucun serveur vidéo, aucun Linux à installer sur le Chromebook et aucun frais d'hébergement backend.

## Déploiement sans terminal sur le Chromebook

1. Crée un compte GitHub gratuit sur https://github.com/join si nécessaire.
2. Crée un dépôt public nommé `montage-ai`.
3. Décompresse `MONTAGE_AI_GitHub_Gratuit.zip` avec l'application Fichiers du Chromebook.
4. Dans le dépôt GitHub, clique **Add file > Upload files** et dépose les fichiers du projet.
5. Le dossier `.github` est caché sur certains systèmes : dans l'application Fichiers, active l'affichage des fichiers cachés avec `Ctrl + H`, puis vérifie que `.github/workflows/deploy.yml` est bien envoyé. Si l'interface d'envoi ne conserve pas le dossier caché, crée le fichier via **Add file > Create new file**, nomme-le `.github/workflows/deploy.yml` et copie son contenu depuis le ZIP.
6. Clique **Commit changes**.
7. Ouvre l'onglet **Settings > Pages** du dépôt.
8. Dans **Build and deployment > Source**, sélectionne **GitHub Actions**.
9. Ouvre l'onglet **Actions** et attends que « Publier MONTAGE AI sur GitHub Pages » affiche une coche verte.
10. L'adresse du site sera de la forme `https://TON-PSEUDO.github.io/montage-ai/`.

Aucun terminal ni Linux n'est nécessaire sur ton Chromebook. GitHub Actions construit et publie le site automatiquement.

## Utilisation

1. Ouvre le lien GitHub Pages dans Chrome.
2. Choisis une petite vidéo de test.
3. Choisis 16:9, 9:16 ou le format d'origine.
4. Choisis le seuil de silence et la durée minimale.
5. Clique « Lancer le montage automatique » et garde l'onglet ouvert.
6. Télécharge le MP4.

Au premier lancement, le navigateur télécharge le moteur FFmpeg WebAssembly (~30 Mo). Il faut une connexion Internet pour ce premier chargement.

## Limites importantes

- Cette version est conçue pour Chromebook avec 4 Go de RAM : limite d'import fixée à 150 Mo ; commencer plutôt par des vidéos de moins de 100 Mo, courtes et en 720p.
- FFmpeg.wasm est beaucoup plus lent qu'un FFmpeg natif et consomme beaucoup de mémoire. Les vidéos longues ou 4K peuvent échouer.
- Le navigateur doit rester ouvert pendant le montage.
- La coupe des silences se base sur le volume audio : musique, bruit ambiant ou micro ouvert peuvent empêcher de détecter les pauses.
- Le filtre de cette première version suppose une piste audio. Les fichiers sans audio ne sont pas encore pris en charge.
- Le ratio 16:9 ou 9:16 est obtenu par mise à l'échelle et bandes de remplissage, pas par recadrage intelligent.
- Les rushs ne sont pas téléversés sur GitHub ; le code du site est public.
- Le moteur FFmpeg est téléchargé depuis les fichiers publiés avec le site ; le premier chargement nécessite Internet.

## Gratuité et confidentialité

- GitHub Pages est disponible gratuitement pour les dépôts publics.
- GitHub Actions fournit le processus de construction/publication du site ; cette utilisation standard est gratuite pour les dépôts publics selon les conditions GitHub.
- Aucun stockage vidéo cloud n'est inclus ou utilisé.
- Aucune clé API n'est demandée ou intégrée dans cette étape.
- Le dépôt et le site publiés sont publics : ne place aucune clé, mot de passe, rush ou donnée personnelle dans le dépôt.

## Étapes futures

2. Sous-titres et zooms (à évaluer selon les performances du Chromebook).
3. Analyse de style depuis des références YouTube (nécessitera un service/API externe et ses quotas).
4. Plan de montage IA JSON et validation.
5. Voix off et connexions API.
6. Timeline de correction.

Les versions des paquets FFmpeg.wasm sont alignées sur la documentation officielle consultée le 24 décembre 2026. Vite est configuré sur la branche 8.x.

Les étapes IA utilisant Gemini ou ElevenLabs ne peuvent pas être promises à 100 % gratuites et illimitées ; elles seront optionnelles et ne seront activées qu'après vérification de leurs quotas et conditions.
