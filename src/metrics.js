'use strict';

const client = require('prom-client');

/**
 * Métriques Prometheus exposées sur /metrics :
 *  - techniques : nombre de requêtes, latence, erreurs (signaux "golden signals")
 *  - métier     : livres, membres, emprunts en cours / en retard
 */
function createMetrics({ getStats, version }) {
  const registry = new client.Registry();
  registry.setDefaultLabels({ app: 'bibliotheque' });
  client.collectDefaultMetrics({ register: registry });

  const httpRequests = new client.Counter({
    name: 'http_requests_total',
    help: 'Nombre total de requêtes HTTP',
    labelNames: ['method', 'route', 'status'],
    registers: [registry],
  });

  const httpDuration = new client.Histogram({
    name: 'http_request_duration_seconds',
    help: 'Durée des requêtes HTTP en secondes',
    labelNames: ['method', 'route', 'status'],
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5],
    registers: [registry],
  });

  new client.Gauge({
    name: 'app_info',
    help: "Version de l'application déployée",
    labelNames: ['version'],
    registers: [registry],
    collect() {
      this.reset();
      this.set({ version }, 1);
    },
  });

  const business = [
    ['library_books_total', 'Nombre de titres dans le catalogue', 'books'],
    ['library_members_total', 'Nombre de membres inscrits', 'members'],
    ['library_loans_active', 'Emprunts en cours', 'active_loans'],
    ['library_loans_overdue', 'Emprunts en retard', 'overdue_loans'],
  ];
  const gauges = business.map(
    ([name, help, key]) => [new client.Gauge({ name, help, registers: [registry] }), key],
  );

  async function refreshBusinessMetrics() {
    try {
      const stats = await getStats();
      for (const [gauge, key] of gauges) gauge.set(stats[key] ?? 0);
    } catch {
      // la base est peut-être indisponible : on garde les dernières valeurs
    }
  }

  function middleware(req, res, next) {
    if (req.path === '/metrics') return next();
    const end = httpDuration.startTimer();
    res.on('finish', () => {
      // après une erreur, Express a déjà réinitialisé req.baseUrl : on le reconstitue depuis l'URL d'origine
      const isApi = req.originalUrl.startsWith('/api/');
      const base = req.baseUrl || (isApi ? '/api' : '');
      const route = req.route ? `${base}${req.route.path}` : isApi ? 'unknown' : 'static';
      const labels = { method: req.method, route, status: String(res.statusCode) };
      httpRequests.inc(labels);
      end(labels);
    });
    next();
  }

  async function handler(_req, res) {
    await refreshBusinessMetrics();
    res.set('Content-Type', registry.contentType);
    res.end(await registry.metrics());
  }

  return { middleware, handler, registry };
}

module.exports = { createMetrics };
