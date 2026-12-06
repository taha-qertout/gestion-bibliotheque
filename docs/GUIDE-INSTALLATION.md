# Guide d'installation — GitHub + runner de production

À faire **une seule fois**, sur le PC qui servira de « serveur de production » pendant la démonstration
(Windows + Docker Desktop). Compter environ 20 minutes.

## 1. Créer le dépôt GitHub

1. Sur GitHub : **New repository** → nom `gestion-bibliotheque` → **Public** (les GitHub Actions sont gratuites
   et illimitées sur un dépôt public) → ne rien cocher → *Create repository*.
2. Dans *Settings → Collaborators*, inviter les deux autres membres du groupe.
3. Depuis le dossier du projet :

```powershell
git remote add origin https://github.com/<votre-compte>/gestion-bibliotheque.git
git push -u origin main
```

Le premier pipeline démarre aussitôt (onglet **Actions**). Les étapes 1 à 3 doivent passer au vert ;
l'étape 4 (Déploiement) attendra le runner — c'est normal.

## 2. Créer l'environnement `production` et ses secrets

*Settings → Environments → New environment* → `production`, puis dans **Environment secrets** :

| Nom | Valeur |
|---|---|
| `POSTGRES_PASSWORD` | un mot de passe fort (ex. généré par un gestionnaire de mots de passe) |
| `GRAFANA_ADMIN_PASSWORD` | un autre mot de passe fort |

## 3. Installer le runner auto-hébergé (la « machine de production »)

*Settings → Actions → Runners → New self-hosted runner → Windows x64* : GitHub affiche les commandes exactes
(téléchargement, `config.cmd --url ... --token ...`). Les exécuter dans PowerShell, dans un dossier **hors** du
projet, par exemple `C:\actions-runner`. Accepter les valeurs par défaut ; répondre **N** à « run as service ».

Puis, pour lancer le runner (à refaire avant chaque démo) :

```powershell
cd C:\actions-runner
.\run.cmd
```

La fenêtre affiche `Listening for Jobs` : le runner attend les déploiements. Docker Desktop doit être démarré.

> Si une ancienne pile a été lancée à la main avec un autre mot de passe, la supprimer **une fois** pour que la base
> soit recréée avec le mot de passe des secrets GitHub : `docker compose down -v` dans le dossier du projet.

Relancer ensuite le pipeline : *Actions → CI/CD Bibliothèque → Run workflow*. L'étape 4 doit passer au vert et
l'application est disponible sur http://localhost:3000 (la version affichée en haut à droite = SHA du commit).

## 4. Protéger la branche `main`

*Settings → Branches → Add branch ruleset* (ou *Add rule*) sur `main` :

- ✅ Require a pull request before merging
- ✅ Require status checks to pass → ajouter **1 · Lint & tests**, **2 · Détection de secrets**,
  **3 · Build, scan & publication de l'image**
- ✅ Block force pushes

Désormais, un code qui casse les tests **ne peut pas** être fusionné.

## 5. Vérifications avant la soutenance

- [ ] Docker Desktop démarré, `.\run.cmd` lancé (« Listening for Jobs »)
- [ ] http://localhost:3000 affiche l'application et sa version
- [ ] http://localhost:3001 affiche le dashboard Grafana
- [ ] Les branches de démo sont prêtes (voir `presentation/SCRIPT-DEMO.md`)
- [ ] Vidéo de secours enregistrée (au cas où le Wi-Fi tombe)
