# ÉTAT DU PROJET — MONTAGE AI

Dernière mise à jour : 2026-12-24

## Choix d'architecture
- Client : ASUS Chromebook, 4 Go RAM.
- Interface : application web statique.
- Hébergement : GitHub Pages sur dépôt public.
- Traitement : FFmpeg.wasm dans le navigateur (single-thread).
- Pas de serveur cloud, pas de terminal Linux, pas de stockage vidéo serveur.
- Les rushs restent dans le navigateur pendant le traitement.

## Étape 1 — Import, coupe des silences, export
### Implémenté dans cette livraison
- Interface web en français, adaptée mobile/Chromebook.
- Import local de fichiers vidéo.
- Limite de fichier à 150 Mo.
- Chargement FFmpeg WebAssembly depuis les assets publiés.
- Détection des silences via `silencedetect`.
- Assemblage des segments actifs avec audio.
- Export MP4 H.264/AAC.
- Choix 16:9, 9:16 ou original.
- Aperçu et téléchargement du MP4.
- Déploiement automatique GitHub Pages via GitHub Actions.

### À tester par l'utilisateur
- Déploiement GitHub Pages depuis son dépôt.
- Premier chargement du cœur FFmpeg (~30 Mo).
- Import et rendu d'un rush réel sur son ASUS Chromebook.
- Vérification du son et de la synchronisation audio/vidéo.

## Non implémenté / reste à faire
- Prise en charge vidéo sans piste audio.
- Progression de rendu fiable (le pourcentage FFmpeg est indicatif/expérimental).
- Nettoyage mémoire et gestion robuste des très gros fichiers.
- Sous-titres, zooms, effets, musique, analyse de style, IA, voix off, timeline.
- Tests sur le matériel exact de l'utilisateur.

## Bugs / risques connus
- WebAssembly et le navigateur consomment beaucoup de RAM : les fichiers lourds peuvent faire planter l'onglet.
- 4 Go RAM : commencer par moins de 100 Mo, vidéo courte, 720p.
- `silencedetect` peut interpréter des pauses comme des silences ou ne rien détecter si le fond sonore est constant.
- La version actuelle suppose que la vidéo contient une piste audio.
- Le ratio vertical/horizontal utilise des bandes de remplissage, pas de recadrage intelligent.
- Le traitement est lent comparé à FFmpeg natif.

## Tests réalisés
- Archive ZIP créée.
- Sources générées.
- Non testé dans un vrai navigateur ChromeOS.
- Non testé sur le Chromebook ASUS de l'utilisateur.
- Non testé par un déploiement GitHub Actions réel.
- Non testé avec une vraie vidéo utilisateur.
