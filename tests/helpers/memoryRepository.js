'use strict';

const { HttpError } = require('../../src/services/library');

/** Repository en mémoire : même interface que le repository PostgreSQL, pour les tests rapides. */
function createMemoryRepository() {
  const db = { books: [], members: [], loans: [], seq: { books: 0, members: 0, loans: 0 } };
  const nextId = (table) => ++db.seq[table];

  const withNames = (loan) => ({
    ...loan,
    book_title: db.books.find((b) => b.id === loan.book_id)?.title,
    member_name: db.members.find((m) => m.id === loan.member_id)?.name,
  });

  return {
    async listBooks(q) {
      const needle = (q || '').toLowerCase();
      return db.books.filter((b) => !needle || `${b.title} ${b.author} ${b.isbn}`.toLowerCase().includes(needle));
    },
    async getBook(id) {
      return db.books.find((b) => b.id === id) || null;
    },
    async createBook({ title, author, isbn, year, copies }) {
      if (db.books.some((b) => b.isbn === isbn)) throw new HttpError(409, 'Cette valeur existe déjà (ISBN ou email en double)');
      const book = { id: nextId('books'), title, author, isbn, year, copies_total: copies, copies_available: copies };
      db.books.push(book);
      return book;
    },
    async deleteBook(id) {
      if (db.loans.some((l) => l.book_id === id)) throw new HttpError(409, 'Impossible : cet élément est lié à des emprunts');
      const before = db.books.length;
      db.books = db.books.filter((b) => b.id !== id);
      return db.books.length < before;
    },
    async listMembers() {
      return db.members.map((m) => ({
        ...m,
        active_loans: db.loans.filter((l) => l.member_id === m.id && !l.returned_at).length,
      }));
    },
    async getMember(id) {
      return db.members.find((m) => m.id === id) || null;
    },
    async createMember({ name, email }) {
      if (db.members.some((m) => m.email === email)) throw new HttpError(409, 'Cette valeur existe déjà (ISBN ou email en double)');
      const member = { id: nextId('members'), name, email };
      db.members.push(member);
      return member;
    },
    async countActiveLoans(memberId) {
      return db.loans.filter((l) => l.member_id === memberId && !l.returned_at).length;
    },
    async listLoans({ active } = {}) {
      return db.loans.filter((l) => !active || !l.returned_at).map(withNames);
    },
    async getLoan(id) {
      const loan = db.loans.find((l) => l.id === id);
      return loan ? withNames(loan) : null;
    },
    async createLoan({ bookId, memberId, borrowedAt, dueAt }) {
      const book = db.books.find((b) => b.id === bookId);
      if (!book || book.copies_available <= 0) return null;
      book.copies_available -= 1;
      const loan = { id: nextId('loans'), book_id: bookId, member_id: memberId, borrowed_at: borrowedAt, due_at: dueAt, returned_at: null };
      db.loans.push(loan);
      return withNames(loan);
    },
    async returnLoan(id, returnedAt) {
      const loan = db.loans.find((l) => l.id === id);
      if (loan && !loan.returned_at) {
        loan.returned_at = returnedAt;
        db.books.find((b) => b.id === loan.book_id).copies_available += 1;
      }
      return withNames(loan);
    },
    async stats(now = new Date()) {
      const active = db.loans.filter((l) => !l.returned_at);
      return {
        books: db.books.length,
        copies: db.books.reduce((n, b) => n + b.copies_total, 0),
        members: db.members.length,
        active_loans: active.length,
        overdue_loans: active.filter((l) => new Date(l.due_at) < now).length,
      };
    },
  };
}

module.exports = { createMemoryRepository };
