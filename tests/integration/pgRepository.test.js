'use strict';

/**
 * Tests d'intégration contre une vraie base PostgreSQL.
 * En CI, la base démarre comme "service" GitHub Actions (voir .github/workflows/ci-cd.yml).
 * En local : DATABASE_URL=postgres://... npm test
 */
const request = require('supertest');
const { createPool, migrate } = require('../../src/db');
const { createPgRepository } = require('../../src/repositories/pgRepository');
const { createLibraryService } = require('../../src/services/library');
const { createApp } = require('../../src/app');

const DATABASE_URL = process.env.DATABASE_URL;
const describeIfDb = DATABASE_URL ? describe : describe.skip;

describeIfDb('Intégration PostgreSQL', () => {
  let pool;
  let app;

  beforeAll(async () => {
    pool = createPool(DATABASE_URL);
    await migrate(pool);
  });

  beforeEach(async () => {
    await pool.query('TRUNCATE loans, books, members RESTART IDENTITY CASCADE');
    app = createApp({ service: createLibraryService(createPgRepository(pool)), version: 'it', logger: { error() {} } });
  });

  afterAll(async () => {
    await pool?.end();
  });

  test('parcours complet : livre → membre → emprunt → retour', async () => {
    const book = (await request(app).post('/api/books').send({ title: 'Dune', author: 'Herbert', isbn: '9780441013593', copies: 2 })).body;
    const member = (await request(app).post('/api/members').send({ name: 'Saad', email: 'saad@example.com' })).body;

    const loan = await request(app).post('/api/loans').send({ bookId: book.id, memberId: member.id });
    expect(loan.status).toBe(201);
    expect(loan.body.book_title).toBe('Dune');

    const { rows } = await pool.query('SELECT copies_available FROM books WHERE id = $1', [book.id]);
    expect(rows[0].copies_available).toBe(1);

    const returned = await request(app).post(`/api/loans/${loan.body.id}/return`);
    expect(returned.status).toBe(200);

    const stats = (await request(app).get('/api/stats')).body;
    expect(stats).toMatchObject({ books: 1, members: 1, active_loans: 0 });
  });

  test('la contrainte UNIQUE sur l\'email est traduite en 409', async () => {
    await request(app).post('/api/members').send({ name: 'A', email: 'dup@example.com' });
    const res = await request(app).post('/api/members').send({ name: 'B', email: 'dup@example.com' });
    expect(res.status).toBe(409);
  });

  test('le stock ne devient jamais négatif (emprunts simultanés)', async () => {
    const book = (await request(app).post('/api/books').send({ title: 'Rare', author: 'X', isbn: '9780000000011', copies: 1 })).body;
    const members = [];
    for (let i = 0; i < 5; i++) {
      members.push((await request(app).post('/api/members').send({ name: `M${i}`, email: `m${i}@example.com` })).body);
    }
    const results = await Promise.all(
      members.map((m) => request(app).post('/api/loans').send({ bookId: book.id, memberId: m.id })),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    const { rows } = await pool.query('SELECT copies_available FROM books WHERE id = $1', [book.id]);
    expect(rows[0].copies_available).toBe(0);
  });
});
