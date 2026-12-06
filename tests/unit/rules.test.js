'use strict';

const rules = require('../../src/domain/rules');

describe('Règles d\'emprunt', () => {
  test('la date de retour est fixée à 14 jours après l\'emprunt', () => {
    const due = rules.computeDueDate(new Date('2026-12-01T10:00:00Z'));
    expect(due.toISOString()).toBe('2026-12-15T10:00:00.000Z');
  });

  test('un membre avec moins de 3 emprunts peut emprunter un livre disponible', () => {
    expect(rules.canBorrow({ activeLoans: 2, copiesAvailable: 1 })).toEqual({ ok: true });
  });

  test('un 4e emprunt est refusé (limite de 3)', () => {
    const decision = rules.canBorrow({ activeLoans: 3, copiesAvailable: 5 });
    expect(decision.ok).toBe(false);
    expect(decision.reason).toMatch(/Limite de 3/);
  });

  test('un livre sans exemplaire disponible ne peut pas être emprunté', () => {
    const decision = rules.canBorrow({ activeLoans: 0, copiesAvailable: 0 });
    expect(decision).toEqual({ ok: false, reason: 'Aucun exemplaire disponible' });
  });
});

describe('Pénalités de retard', () => {
  const due = new Date('2026-12-15T10:00:00Z');

  test('aucune pénalité si le livre est rendu à temps', () => {
    expect(rules.lateFee(due, new Date('2026-12-15T09:00:00Z'))).toBe(0);
  });

  test('2 DH par jour de retard entamé', () => {
    expect(rules.daysLate(due, new Date('2026-12-18T10:00:00Z'))).toBe(3);
    expect(rules.lateFee(due, new Date('2026-12-18T10:00:00Z'))).toBe(6);
    expect(rules.lateFee(due, new Date('2026-12-15T11:00:00Z'))).toBe(2);
  });
});

describe('Validation des données', () => {
  test.each([
    ['9782070612758', true],
    ['978-2-07-061275-8', true],
    ['207061275X', true],
    ['12345', false],
    ['', false],
  ])('ISBN %s → %s', (isbn, expected) => {
    expect(rules.isValidIsbn(isbn)).toBe(expected);
  });

  test('un livre valide ne produit aucune erreur', () => {
    expect(rules.validateBook({ title: 'Dune', author: 'Frank Herbert', isbn: '9780441013593', year: 1965, copies: 2 })).toEqual([]);
  });

  test('un livre incomplet produit des erreurs explicites', () => {
    const errors = rules.validateBook({ title: '', author: '', isbn: 'abc', copies: 0 });
    expect(errors).toHaveLength(4);
  });

  test('un membre doit avoir un nom et un email valide', () => {
    expect(rules.validateMember({ name: 'Taha', email: 'taha@example.com' })).toEqual([]);
    expect(rules.validateMember({ name: '', email: 'pas-un-email' })).toHaveLength(2);
  });
});
