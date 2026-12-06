'use strict';

const { createApp } = require('./app');
const { createPool, waitForDatabase, migrate, seed } = require('./db');
const { createPgRepository } = require('./repositories/pgRepository');
const { createLibraryService } = require('./services/library');

const PORT = Number(process.env.PORT) || 3000;
const VERSION = process.env.APP_VERSION || 'dev';
const DATABASE_URL = process.env.DATABASE_URL;

async function main() {
  if (!DATABASE_URL) {
    console.error('La variable DATABASE_URL est obligatoire');
    process.exit(1);
  }

  const pool = createPool(DATABASE_URL);
  await waitForDatabase(pool);
  await migrate(pool);
  if (process.env.SEED_DATA !== 'false' && (await seed(pool))) {
    console.log('Données de démonstration insérées');
  }

  const service = createLibraryService(createPgRepository(pool));
  const app = createApp({ service, version: VERSION, healthCheck: () => pool.query('SELECT 1') });

  const server = app.listen(PORT, () => {
    console.log(`Bibliothèque (version ${VERSION}) démarrée sur http://localhost:${PORT}`);
  });

  // Arrêt propre quand Docker envoie SIGTERM (docker stop / redéploiement)
  const shutdown = (signal) => {
    console.log(`${signal} reçu, arrêt en cours...`);
    server.close(() => pool.end().then(() => process.exit(0)));
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((err) => {
  console.error('Échec du démarrage :', err);
  process.exit(1);
});
