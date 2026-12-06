'use strict';

const rules = require('../domain/rules');

class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

function toId(value, label) {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, `${label} invalide`);
  return id;
}

/**
 * Couche service : applique les règles métier et délègue le stockage au repository.
 * Le repository est injecté, ce qui permet de tester sans base de données.
 */
function createLibraryService(repo, { now = () => new Date() } = {}) {
  return {
    listBooks: (q) => repo.listBooks(q),

    async createBook(data) {
      const errors = rules.validateBook(data);
      if (errors.length) throw new HttpError(400, 'Données invalides', errors);
      return repo.createBook({
        title: String(data.title).trim(),
        author: String(data.author).trim(),
        isbn: String(data.isbn).replace(/[-\s]/g, ''),
        year: data.year ? Number(data.year) : null,
        copies: Number(data.copies ?? 1),
      });
    },

    async deleteBook(idParam) {
      const id = toId(idParam, 'Identifiant de livre');
      const deleted = await repo.deleteBook(id);
      if (!deleted) throw new HttpError(404, 'Livre introuvable');
    },

    listMembers: () => repo.listMembers(),

    async createMember(data) {
      const errors = rules.validateMember(data);
      if (errors.length) throw new HttpError(400, 'Données invalides', errors);
      return repo.createMember({ name: String(data.name).trim(), email: String(data.email).trim().toLowerCase() });
    },

    async listLoans({ active } = {}) {
      const loans = await repo.listLoans({ active });
      const current = now();
      return loans.map((loan) => ({
        ...loan,
        overdue: !loan.returned_at && rules.daysLate(loan.due_at, current) > 0,
        late_fee: loan.returned_at ? rules.lateFee(loan.due_at, loan.returned_at) : rules.lateFee(loan.due_at, current),
      }));
    },

    async borrow({ bookId, memberId }) {
      const book = await repo.getBook(toId(bookId, 'Identifiant de livre'));
      if (!book) throw new HttpError(404, 'Livre introuvable');
      const member = await repo.getMember(toId(memberId, 'Identifiant de membre'));
      if (!member) throw new HttpError(404, 'Membre introuvable');

      const activeLoans = await repo.countActiveLoans(member.id);
      const decision = rules.canBorrow({ activeLoans, copiesAvailable: book.copies_available });
      if (!decision.ok) throw new HttpError(409, decision.reason);

      const borrowedAt = now();
      const loan = await repo.createLoan({
        bookId: book.id,
        memberId: member.id,
        borrowedAt,
        dueAt: rules.computeDueDate(borrowedAt),
      });
      if (!loan) throw new HttpError(409, 'Aucun exemplaire disponible');
      return loan;
    },

    async returnBook(loanIdParam) {
      const id = toId(loanIdParam, "Identifiant d'emprunt");
      const loan = await repo.getLoan(id);
      if (!loan) throw new HttpError(404, 'Emprunt introuvable');
      if (loan.returned_at) throw new HttpError(409, 'Ce livre a déjà été rendu');
      const returnedAt = now();
      const updated = await repo.returnLoan(id, returnedAt);
      return { ...updated, late_fee: rules.lateFee(updated.due_at, returnedAt) };
    },

    stats: () => repo.stats(now()),
  };
}

module.exports = { createLibraryService, HttpError };
