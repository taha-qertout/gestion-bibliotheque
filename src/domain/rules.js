'use strict';

/**
 * Règles métier de la bibliothèque.
 * Fonctions pures (sans base de données) : faciles à tester unitairement.
 */

const MAX_ACTIVE_LOANS = 3; // un membre ne peut pas avoir plus de 3 emprunts en cours
const LOAN_DURATION_DAYS = 14; // durée d'un emprunt
const LATE_FEE_PER_DAY = 2; // pénalité de retard en DH par jour

const DAY_MS = 24 * 60 * 60 * 1000;

function computeDueDate(borrowedAt) {
  return new Date(new Date(borrowedAt).getTime() + LOAN_DURATION_DAYS * DAY_MS);
}

/**
 * Un membre peut-il emprunter ce livre ?
 * @returns {{ ok: boolean, reason?: string }}
 */
function canBorrow({ activeLoans, copiesAvailable }) {
  if (activeLoans >= MAX_ACTIVE_LOANS) {
    return { ok: false, reason: `Limite de ${MAX_ACTIVE_LOANS} emprunts en cours atteinte` };
  }
  if (copiesAvailable <= 0) {
    return { ok: false, reason: 'Aucun exemplaire disponible' };
  }
  return { ok: true };
}

function daysLate(dueAt, at = new Date()) {
  const diff = new Date(at).getTime() - new Date(dueAt).getTime();
  return diff > 0 ? Math.ceil(diff / DAY_MS) : 0;
}

function lateFee(dueAt, returnedAt = new Date()) {
  return daysLate(dueAt, returnedAt) * LATE_FEE_PER_DAY;
}

function isValidIsbn(isbn) {
  const digits = String(isbn || '').replace(/[-\s]/g, '');
  return /^(\d{9}[\dX]|\d{13})$/.test(digits);
}

function validateBook(data = {}) {
  const errors = [];
  if (!data.title || !String(data.title).trim()) errors.push('Le titre est obligatoire');
  if (!data.author || !String(data.author).trim()) errors.push("L'auteur est obligatoire");
  if (!isValidIsbn(data.isbn)) errors.push("L'ISBN doit contenir 10 ou 13 chiffres");
  const copies = Number(data.copies ?? 1);
  if (!Number.isInteger(copies) || copies < 1) errors.push("Le nombre d'exemplaires doit être un entier ≥ 1");
  if (data.year !== undefined && data.year !== null && data.year !== '') {
    const year = Number(data.year);
    if (!Number.isInteger(year) || year < 0 || year > new Date().getFullYear()) {
      errors.push("L'année de publication est invalide");
    }
  }
  return errors;
}

function validateMember(data = {}) {
  const errors = [];
  if (!data.name || !String(data.name).trim()) errors.push('Le nom est obligatoire');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(data.email || ''))) errors.push("L'email est invalide");
  return errors;
}

module.exports = {
  MAX_ACTIVE_LOANS,
  LOAN_DURATION_DAYS,
  LATE_FEE_PER_DAY,
  computeDueDate,
  canBorrow,
  daysLate,
  lateFee,
  isValidIsbn,
  validateBook,
  validateMember,
};
