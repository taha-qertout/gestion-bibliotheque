<p align="center"><img src="public/logo.svg" alt="Logo BiblioFlow" width="120"></p>

# BiblioFlow — Gestion de bibliothèque avec CI/CD

**BiblioFlow** (Biblio + *flow*, le flux de la première voie DevOps) est une application web de gestion d'une bibliothèque (livres, membres, emprunts), **conteneurisée avec Docker**
et livrée automatiquement par un **pipeline CI/CD GitHub Actions**.

> Projet du module **Conteneurisation et DevOps** — Saad Allah Gharnouk · Taha Qertout · Achraf Bekkali

## Fonctionnalités

- Catalogue de livres : ajout, recherche (titre, auteur, ISBN), suppression, suivi des exemplaires disponibles
- Membres : inscription, nombre d'emprunts en cours
- Emprunts : durée de 14 jours, **3 emprunts maximum** par membre, retour, **pénalité de 2 DH par jour de retard**
- Indicateurs : titres, membres, emprunts en cours / en retard
- Supervision : métriques Prometheus + tableau de bord Grafana

## Architecture

```mermaid
flowchart LR
    subgraph Dev["Développeur"]
      code["Code + tests"] -->|git push / PR| gh["GitHub"]
    end
    subgraph CI["GitHub Actions (runners GitHub)"]
      q["1 · Lint & tests<br/>(+ PostgreSQL de test)"]
      s["2 · Détection de secrets<br/>(Gitleaks)"]
      b["3 · Build image Docker<br/>scan Trivy · test de fumée"]
      q --> b
      s --> b
    end
    gh --> q & s
    b -->|docker push| reg[("GitHub Container<br/>Registry")]
    subgraph Prod["Machine de production (runner auto-hébergé)"]
      d["4 · Déploiement<br/>docker compose pull + up"]
      app["app (Node.js)"] --> db[("PostgreSQL")]
      prom["Prometheus"] -->|/metrics| app
      graf["Grafana"] --> prom
    end
    reg --> d --> app
```

| Composant | Technologie |
|---|---|
| Application | Node.js 24, Express 5, HTML/CSS/JS |
| Base de données | PostgreSQL 17 (volume Docker persistant) |
| Tests | Jest + Supertest (unitaires, API, intégration PostgreSQL) |
| Conteneurs | Dockerfile multi-stage, utilisateur non-root, healthcheck · Docker Compose |
| CI/CD | GitHub Actions · GitHub Container Registry · runner auto-hébergé |
| Sécurité | ESLint, npm audit, Gitleaks, Trivy, Dependabot, secrets GitHub |
| Supervision | Prometheus + Grafana (dashboard provisionné automatiquement) |

## Démarrage rapide (une seule commande)

Prérequis : Docker Desktop.

```bash
cp .env.example .env          # puis changer les mots de passe dans .env
docker compose up -d --build
```

| Service | URL |
|---|---|
| Application | http://localhost:3000 |
| Grafana (dashboard « BiblioFlow — Supervision ») | http://localhost:3001 |
| Prometheus | http://localhost:9090 |

Arrêt : `docker compose down` (les données sont conservées) · `docker compose down -v` (supprime aussi les données).

## Développement local

```bash
npm ci
npm run lint
npm test                      # tests unitaires et API (sans base)
DATABASE_URL=postgres://user:pass@localhost:5432/db npm test   # + tests d'intégration
```

## Pipeline CI/CD

Fichiers : [`.github/workflows/ci-cd.yml`](.github/workflows/ci-cd.yml) et [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)

| Étape | Pull request | Merge sur `main` |
|---|:---:|:---:|
| 1 · Lint (ESLint), tests unitaires + intégration, `npm audit` | ✅ | ✅ |
| 2 · Détection de secrets (Gitleaks, tout l'historique) | ✅ | ✅ |
| 3 · Build de l'image, scan Trivy, test de fumée du conteneur | ✅ | ✅ |
| 3 · Publication de l'image `ghcr.io/<compte>/<depot>:<sha>` | | ✅ |
| 4 · Déploiement sur la machine de production + health check | | ✅ |

**Rollback** : onglet *Actions* → *Déploiement* → *Run workflow* → saisir le SHA court d'une version précédente.

Mise en place du dépôt GitHub et du runner : voir [docs/GUIDE-INSTALLATION.md](docs/GUIDE-INSTALLATION.md).
Mesures de sécurité : voir [SECURITY.md](SECURITY.md).

## API REST

| Méthode | Route | Description |
|---|---|---|
| GET | `/health` | État de l'application et version |
| GET | `/metrics` | Métriques Prometheus |
| GET | `/api/stats` | Indicateurs |
| GET / POST | `/api/books` (`?q=`) | Lister / rechercher / ajouter des livres |
| DELETE | `/api/books/:id` | Supprimer un livre |
| GET / POST | `/api/members` | Lister / inscrire des membres |
| GET / POST | `/api/loans` | Lister les emprunts / emprunter |
| POST | `/api/loans/:id/return` | Retourner un livre |

## Structure du dépôt

```
├── src/
│   ├── domain/rules.js          # règles métier (fonctions pures)
│   ├── services/library.js      # logique applicative
│   ├── repositories/            # accès PostgreSQL
│   ├── db/                      # schéma, migrations, données de démo
│   ├── metrics.js               # métriques Prometheus
│   ├── app.js / server.js       # API Express
├── public/                      # interface web
├── tests/                       # unitaires, API, intégration
├── monitoring/                  # Prometheus (+ alertes) et Grafana
├── .github/workflows/           # pipeline CI/CD
├── Dockerfile · docker-compose.yml
```
