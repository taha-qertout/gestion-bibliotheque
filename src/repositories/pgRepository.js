'use strict';

const { HttpError } = require('../services/library');

const LOAN_SELECT = `
  SELECT l.id, l.book_id, l.member_id, l.borrowed_at, l.due_at, l.returned_at,
         b.title AS book_title, m.name AS member_name
  FROM loans l
  JOIN books b ON b.id = l.book_id
  JOIN members m ON m.id = l.member_id`;

/** Traduit les erreurs PostgreSQL connues en erreurs HTTP lisibles. */
function mapPgError(err) {
  if (err.code === '23505') return new HttpError(409, 'Cette valeur existe déjà (ISBN ou email en double)');
  if (err.code === '23503') return new HttpError(409, 'Impossible : cet élément est lié à des emprunts');
  return err;
}

async function run(fn) {
  try {
    return await fn();
  } catch (err) {
    throw mapPgError(err);
  }
}

function createPgRepository(pool) {
  return {
    async listBooks(q) {
      if (q) {
        const { rows } = await pool.query(
          `SELECT * FROM books WHERE title ILIKE $1 OR author ILIKE $1 OR isbn ILIKE $1 ORDER BY title`,
          [`%${q}%`],
        );
        return rows;
      }
      const { rows } = await pool.query('SELECT * FROM books ORDER BY title');
      return rows;
    },

    async getBook(id) {
      const { rows } = await pool.query('SELECT * FROM books WHERE id = $1', [id]);
      return rows[0] || null;
    },

    createBook({ title, author, isbn, year, copies }) {
      return run(async () => {
        const { rows } = await pool.query(
          `INSERT INTO books (title, author, isbn, year, copies_total, copies_available)
           VALUES ($1, $2, $3, $4, $5, $5) RETURNING *`,
          [title, author, isbn, year, copies],
        );
        return rows[0];
      });
    },

    deleteBook(id) {
      return run(async () => {
        const { rowCount } = await pool.query('DELETE FROM books WHERE id = $1', [id]);
        return rowCount > 0;
      });
    },

    async listMembers() {
      const { rows } = await pool.query(`
        SELECT m.*, COUNT(l.id) FILTER (WHERE l.returned_at IS NULL)::int AS active_loans
        FROM members m LEFT JOIN loans l ON l.member_id = m.id
        GROUP BY m.id ORDER BY m.name`);
      return rows;
    },

    async getMember(id) {
      const { rows } = await pool.query('SELECT * FROM members WHERE id = $1', [id]);
      return rows[0] || null;
    },

    createMember({ name, email }) {
      return run(async () => {
        const { rows } = await pool.query('INSERT INTO members (name, email) VALUES ($1, $2) RETURNING *', [name, email]);
        return rows[0];
      });
    },

    async countActiveLoans(memberId) {
      const { rows } = await pool.query(
        'SELECT COUNT(*)::int AS n FROM loans WHERE member_id = $1 AND returned_at IS NULL',
        [memberId],
      );
      return rows[0].n;
    },

    async listLoans({ active } = {}) {
      const where = active ? 'WHERE l.returned_at IS NULL' : '';
      const { rows } = await pool.query(`${LOAN_SELECT} ${where} ORDER BY l.returned_at IS NOT NULL, l.due_at`);
      return rows;
    },

    async getLoan(id) {
      const { rows } = await pool.query(`${LOAN_SELECT} WHERE l.id = $1`, [id]);
      return rows[0] || null;
    },

    /** Emprunt atomique : on ne décrémente le stock que s'il reste un exemplaire. */
    async createLoan({ bookId, memberId, borrowedAt, dueAt }) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const upd = await client.query(
          'UPDATE books SET copies_available = copies_available - 1 WHERE id = $1 AND copies_available > 0',
          [bookId],
        );
        if (upd.rowCount === 0) {
          await client.query('ROLLBACK');
          return null;
        }
        const { rows } = await client.query(
          'INSERT INTO loans (book_id, member_id, borrowed_at, due_at) VALUES ($1, $2, $3, $4) RETURNING id',
          [bookId, memberId, borrowedAt, dueAt],
        );
        await client.query('COMMIT');
        return this.getLoan(rows[0].id);
      } catch (err) {
        await client.query('ROLLBACK');
        throw mapPgError(err);
      } finally {
        client.release();
      }
    },

    async returnLoan(id, returnedAt) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const { rows } = await client.query(
          'UPDATE loans SET returned_at = $2 WHERE id = $1 AND returned_at IS NULL RETURNING book_id',
          [id, returnedAt],
        );
        if (rows.length) {
          await client.query('UPDATE books SET copies_available = copies_available + 1 WHERE id = $1', [rows[0].book_id]);
        }
        await client.query('COMMIT');
        return this.getLoan(id);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },

    async stats(now = new Date()) {
      const { rows } = await pool.query(
        `SELECT
           (SELECT COUNT(*) FROM books)::int AS books,
           (SELECT COALESCE(SUM(copies_total), 0) FROM books)::int AS copies,
           (SELECT COUNT(*) FROM members)::int AS members,
           (SELECT COUNT(*) FROM loans WHERE returned_at IS NULL)::int AS active_loans,
           (SELECT COUNT(*) FROM loans WHERE returned_at IS NULL AND due_at < $1)::int AS overdue_loans`,
        [now],
      );
      return rows[0];
    },
  };
}

module.exports = { createPgRepository };
