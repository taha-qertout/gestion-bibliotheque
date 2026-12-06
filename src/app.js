'use strict';

const path = require('node:path');
const express = require('express');
const { createMetrics } = require('./metrics');
const { HttpError } = require('./services/library');

/**
 * Construit l'application Express.
 * Les dépendances (service, healthCheck) sont injectées : en test, on passe un
 * repository en mémoire ; en production, le repository PostgreSQL.
 */
function createApp({ service, version = 'dev', healthCheck = async () => true, logger = console }) {
  const app = express();
  const metrics = createMetrics({ getStats: () => service.stats(), version });

  app.disable('x-powered-by');
  app.use(metrics.middleware);
  app.use(express.json({ limit: '100kb' }));
  app.use((_req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
    });
    next();
  });
  app.use(express.static(path.join(__dirname, '..', 'public')));

  app.get('/health', async (_req, res) => {
    try {
      await healthCheck();
      res.json({ status: 'ok', version });
    } catch (err) {
      res.status(503).json({ status: 'error', version, error: err.message });
    }
  });
  app.get('/metrics', metrics.handler);

  const api = express.Router();
  api.get('/version', (_req, res) => res.json({ version }));
  api.get('/stats', async (_req, res) => res.json(await service.stats()));

  api.get('/books', async (req, res) => res.json(await service.listBooks(req.query.q)));
  api.post('/books', async (req, res) => res.status(201).json(await service.createBook(req.body)));
  api.delete('/books/:id', async (req, res) => {
    await service.deleteBook(req.params.id);
    res.status(204).end();
  });

  api.get('/members', async (_req, res) => res.json(await service.listMembers()));
  api.post('/members', async (req, res) => res.status(201).json(await service.createMember(req.body)));

  api.get('/loans', async (req, res) => res.json(await service.listLoans({ active: req.query.active === 'true' })));
  api.post('/loans', async (req, res) => res.status(201).json(await service.borrow(req.body || {})));
  api.post('/loans/:id/return', async (req, res) => res.json(await service.returnBook(req.params.id)));

  app.use('/api', api);
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Route introuvable' }));

  // Gestion centralisée des erreurs (Express 5 transmet les erreurs des handlers async)
  app.use((err, _req, res, _next) => {
    if (err instanceof HttpError) {
      return res.status(err.status).json({ error: err.message, details: err.details });
    }
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'JSON invalide' });
    }
    logger.error(err);
    return res.status(500).json({ error: 'Erreur interne du serveur' });
  });

  return app;
}

module.exports = { createApp };
