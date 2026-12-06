'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');

const SCHEMA = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');

const SEED_BOOKS = [
  ['L\'Alchimiste', 'Paulo Coelho', '9782290004449', 1988, 3],
  ['Le Petit Prince', 'Antoine de Saint-Exupéry', '9782070612758', 1943, 2],
  ['La Boîte à merveilles', 'Ahmed Sefrioui', '9782020059060', 1954, 2],
  ['Clean Code', 'Robert C. Martin', '9780132350884', 2008, 1],
  ['The DevOps Handbook', 'Gene Kim', '9781942788003', 2016, 2],
];

const SEED_MEMBERS = [
  ['Saad Allah Gharnouk', 'saad@bibliotheque.local'],
  ['Taha Qertout', 'taha@bibliotheque.local'],
  ['Achraf Bekkali', 'achraf@bibliotheque.local'],
];

function createPool(connectionString) {
  return new Pool({ connectionString, max: 10 });
}

/** Attend que PostgreSQL soit prêt (utile au démarrage des conteneurs). */
async function waitForDatabase(pool, { retries = 30, delayMs = 1000, log = console } = {}) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      await pool.query('SELECT 1');
      return;
    } catch (err) {
      if (attempt === retries) throw err;
      log.info?.(`Base de données indisponible (tentative ${attempt}/${retries}) : ${err.message}`);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}

async function migrate(pool) {
  await pool.query(SCHEMA);
}

/** Insère quelques données de démonstration si la base est vide. */
async function seed(pool) {
  const { rows } = await pool.query('SELECT COUNT(*)::int AS n FROM books');
  if (rows[0].n > 0) return false;
  for (const [title, author, isbn, year, copies] of SEED_BOOKS) {
    await pool.query(
      `INSERT INTO books (title, author, isbn, year, copies_total, copies_available)
       VALUES ($1, $2, $3, $4, $5, $5) ON CONFLICT (isbn) DO NOTHING`,
      [title, author, isbn, year, copies],
    );
  }
  for (const [name, email] of SEED_MEMBERS) {
    await pool.query('INSERT INTO members (name, email) VALUES ($1, $2) ON CONFLICT (email) DO NOTHING', [name, email]);
  }
  // Deux emprunts de démonstration : un en cours, un en retard (emprunté il y a 18 jours)
  for (const [isbn, email, daysAgo] of [
    ['9782290004449', 'achraf@bibliotheque.local', 3],
    ['9782070612758', 'saad@bibliotheque.local', 18],
  ]) {
    await pool.query(
      `WITH b AS (UPDATE books SET copies_available = copies_available - 1 WHERE isbn = $1 RETURNING id)
       INSERT INTO loans (book_id, member_id, borrowed_at, due_at)
       SELECT b.id, m.id, now() - make_interval(days => $3), now() - make_interval(days => $3) + interval '14 days'
       FROM b, members m WHERE m.email = $2`,
      [isbn, email, daysAgo],
    );
  }
  return true;
}

module.exports = { createPool, waitForDatabase, migrate, seed };
