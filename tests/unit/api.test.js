'use strict';

const request = require('supertest');
const { createApp } = require('../../src/app');
const { createLibraryService } = require('../../src/services/library');
const { createMemoryRepository } = require('../helpers/memoryRepository');

function setup({ now } = {}) {
  let current = now || new Date('2026-12-01T10:00:00Z');
  const service = createLibraryService(createMemoryRepository(), { now: () => current });
  const app = createApp({ service, version: 'test', logger: { error() {} } });
  return { app, advanceDays: (d) => (current = new Date(current.getTime() + d * 86400000)) };
}

async function createBook(app, overrides = {}) {
  const res = await request(app)
    .post('/api/books')
    .send({ title: 'Le Petit Prince', author: 'Saint-Exupéry', isbn: '9782070612758', copies: 1, ...overrides });
  return res.body;
}

async function createMember(app, overrides = {}) {
  const res = await request(app).post('/api/members').send({ name: 'Achraf', email: 'achraf@example.com', ...overrides });
  return res.body;
}

describe('API — santé et version', () => {
  test('GET /health répond ok avec la version', async () => {
    const { app } = setup();
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', version: 'test' });
  });

  test('GET /metrics expose les métriques Prometheus', async () => {
    const { app } = setup();
    await request(app).get('/api/books');
    const res = await request(app).get('/metrics');
    expect(res.status).toBe(200);
    expect(res.text).toContain('http_requests_total');
    expect(res.text).toContain('library_loans_active');
  });

  test('une route inconnue renvoie 404', async () => {
    const { app } = setup();
    expect((await request(app).get('/api/inexistant')).status).toBe(404);
  });
});

describe('API — livres', () => {
  test('ajout puis recherche d\'un livre', async () => {
    const { app } = setup();
    const created = await createBook(app);
    expect(created).toMatchObject({ id: 1, copies_available: 1 });

    const res = await request(app).get('/api/books?q=prince');
    expect(res.body).toHaveLength(1);
  });

  test('un livre invalide est refusé avec 400', async () => {
    const { app } = setup();
    const res = await request(app).post('/api/books').send({ title: 'X' });
    expect(res.status).toBe(400);
    expect(res.body.details.length).toBeGreaterThan(0);
  });

  test('un ISBN en double est refusé avec 409', async () => {
    const { app } = setup();
    await createBook(app);
    const res = await request(app).post('/api/books').send({ title: 'Autre', author: 'Y', isbn: '9782070612758' });
    expect(res.status).toBe(409);
  });

  test('un JSON mal formé renvoie 400', async () => {
    const { app } = setup();
    const res = await request(app).post('/api/books').set('Content-Type', 'application/json').send('{oops');
    expect(res.status).toBe(400);
  });
});

describe('API — emprunts', () => {
  test('emprunter puis rendre un livre met à jour le stock', async () => {
    const { app } = setup();
    const book = await createBook(app);
    const member = await createMember(app);

    const loan = await request(app).post('/api/loans').send({ bookId: book.id, memberId: member.id });
    expect(loan.status).toBe(201);
    expect(new Date(loan.body.due_at).toISOString()).toBe('2026-12-15T10:00:00.000Z');

    const stockAfterLoan = (await request(app).get('/api/books')).body[0].copies_available;
    expect(stockAfterLoan).toBe(0);

    const returned = await request(app).post(`/api/loans/${loan.body.id}/return`);
    expect(returned.status).toBe(200);
    expect(returned.body.late_fee).toBe(0);
    expect((await request(app).get('/api/books')).body[0].copies_available).toBe(1);
  });

  test('impossible d\'emprunter un livre sans exemplaire disponible', async () => {
    const { app } = setup();
    const book = await createBook(app);
    const a = await createMember(app);
    const b = await createMember(app, { email: 'saad@example.com' });
    await request(app).post('/api/loans').send({ bookId: book.id, memberId: a.id });

    const res = await request(app).post('/api/loans').send({ bookId: book.id, memberId: b.id });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('Aucun exemplaire disponible');
  });

  test('un membre ne peut pas dépasser 3 emprunts en cours', async () => {
    const { app } = setup();
    const member = await createMember(app);
    const isbns = ['9780000000001', '9780000000002', '9780000000003', '9780000000004'];
    const books = [];
    for (const isbn of isbns) books.push(await createBook(app, { isbn, title: `Livre ${isbn}` }));

    for (const book of books.slice(0, 3)) {
      expect((await request(app).post('/api/loans').send({ bookId: book.id, memberId: member.id })).status).toBe(201);
    }
    const fourth = await request(app).post('/api/loans').send({ bookId: books[3].id, memberId: member.id });
    expect(fourth.status).toBe(409);
    expect(fourth.body.error).toMatch(/Limite de 3/);
  });

  test('un retour en retard calcule la pénalité', async () => {
    const { app, advanceDays } = setup();
    const book = await createBook(app);
    const member = await createMember(app);
    const loan = (await request(app).post('/api/loans').send({ bookId: book.id, memberId: member.id })).body;

    advanceDays(17); // 3 jours de retard
    const overdue = (await request(app).get('/api/loans')).body[0];
    expect(overdue.overdue).toBe(true);
    expect((await request(app).get('/api/stats')).body.overdue_loans).toBe(1);

    const returned = await request(app).post(`/api/loans/${loan.id}/return`);
    expect(returned.body.late_fee).toBe(6);
  });

  test('rendre deux fois le même livre est refusé', async () => {
    const { app } = setup();
    const book = await createBook(app);
    const member = await createMember(app);
    const loan = (await request(app).post('/api/loans').send({ bookId: book.id, memberId: member.id })).body;
    await request(app).post(`/api/loans/${loan.id}/return`);
    expect((await request(app).post(`/api/loans/${loan.id}/return`)).status).toBe(409);
  });

  test('un identifiant invalide renvoie 400, un livre inconnu 404', async () => {
    const { app } = setup();
    const member = await createMember(app);
    expect((await request(app).post('/api/loans').send({ bookId: 'abc', memberId: member.id })).status).toBe(400);
    expect((await request(app).post('/api/loans').send({ bookId: 99, memberId: member.id })).status).toBe(404);
  });
});
