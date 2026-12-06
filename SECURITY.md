# Note de sécurité (DevSecOps)

Mesures de sécurité appliquées dans le projet, de l'écriture du code jusqu'à l'exploitation.

## 1. Gestion des secrets

- **Aucun secret dans le dépôt** : `.env` est dans `.gitignore`, seul `.env.example` (valeurs factices) est versionné.
- En production, les mots de passe (`POSTGRES_PASSWORD`, `GRAFANA_ADMIN_PASSWORD`) sont stockés dans les
  **secrets GitHub** (environnement `production`) et injectés au moment du déploiement : ils n'apparaissent jamais
  dans les journaux (masquage automatique).
- `docker-compose.yml` refuse de démarrer si un mot de passe n'est pas défini (`${VAR:?message}`).
- Accès au registre d'images via le jeton éphémère `GITHUB_TOKEN` (aucun mot de passe personnel).

## 2. Contrôles automatiques dans le pipeline (« shift left »)

| Contrôle | Outil | Effet |
|---|---|---|
| Qualité du code | ESLint | bloque la PR en cas d'erreur |
| Tests unitaires, API, intégration | Jest + PostgreSQL | bloque la PR si un test échoue |
| Dépendances vulnérables | `npm audit --audit-level=high` | bloque si faille haute/critique |
| Secrets commités | Gitleaks (tout l'historique Git) | bloque si un secret est détecté |
| Image Docker | Trivy (HIGH/CRITICAL corrigeables) | bloque la publication de l'image |
| Mises à jour | Dependabot (npm, Docker, Actions) | PR hebdomadaires de mise à jour |

## 3. Revue de code et protection de `main`

- Travail sur des branches `feature/*`, intégration uniquement par **pull request**.
- Règle de protection de `main` : PR obligatoire, **les checks CI doivent passer**, push direct interdit.
- Conventional Commits (`feat:`, `fix:`, `test:`, `ci:`, `docs:`…) pour un historique lisible.

## 4. Durcissement des conteneurs

- Image de base **Alpine** minimale, build **multi-stage** (pas d'outils de build dans l'image finale).
- `npm`, `npx`, `yarn` et `corepack` supprimés de l'image d'exécution.
- Exécution avec l'utilisateur **non-root** `node`.
- `HEALTHCHECK` Docker + redémarrage automatique (`restart: unless-stopped`).
- Réseaux Docker séparés : la base de données n'est pas exposée sur la machine hôte ni au réseau de supervision.
- Images tierces et outils du pipeline **épinglés à une version** (Trivy, Gitleaks, PostgreSQL, Prometheus, Grafana).

## 5. Sécurité applicative

- Requêtes SQL **paramétrées** (protection contre l'injection SQL).
- Validation des entrées côté serveur (ISBN, email, nombres) et messages d'erreur sans détails internes.
- Échappement HTML côté interface (protection XSS), en-têtes `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`.
- Emprunt **atomique** en transaction : le stock ne peut pas devenir négatif.
- Permissions GitHub Actions au **moindre privilège** (`contents: read` par défaut, `packages: write` seulement pour la publication).

## 6. Exploitation

- Métriques Prometheus (trafic, latence, erreurs, saturation + métriques métier), dashboard Grafana.
- Alertes : application indisponible > 1 min, taux d'erreurs 5xx > 5 % pendant 5 min.
- **Rollback** en un clic vers une version précédente (workflow « Déploiement »).

## Pistes d'amélioration

Signature des images (Cosign), génération d'un SBOM, analyse statique SAST (CodeQL / SonarQube),
HTTPS via un reverse proxy, gestion des secrets avec Vault.
