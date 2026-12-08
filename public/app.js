'use strict';

const $ = (sel) => document.querySelector(sel);

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function formatDate(value) {
  return value ? new Date(value).toLocaleDateString('fr-FR') : '—';
}

let toastTimer;
function toast(message, type = 'ok') {
  const el = $('#toast');
  el.textContent = message;
  el.className = `toast ${type}`;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), 3500);
}

async function api(path, options = {}) {
  const res = await fetch(`/api${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  if (res.status === 204) return null;
  const data = await res.json();
  if (!res.ok) {
    const details = data.details ? ` : ${data.details.join(', ')}` : '';
    throw new Error(`${data.error}${details}`);
  }
  return data;
}

async function loadStats() {
  const s = await api('/stats');
  $('#stat-books').textContent = s.books;
  $('#stat-members').textContent = s.members;
  $('#stat-active').textContent = s.active_loans;
  $('#stat-overdue').textContent = s.overdue_loans;
  $('#stat-overdue').closest('.figure').classList.toggle('is-hot', s.overdue_loans > 0);
}

// Un carré par exemplaire physique : plein = en rayon, vide = emprunté.
function copiesMarks(available, total) {
  const shown = Math.min(total, 12);
  const marks = Array.from({ length: shown }, (_, i) => `<i class="copy${i < available ? ' in' : ''}"></i>`).join('');
  return `<span class="copies${available ? '' : ' none'}" title="${available} exemplaire(s) en rayon sur ${total}">
    <span class="copies-marks" aria-hidden="true">${marks}</span><span class="copies-count">${available} / ${total}</span></span>`;
}

let books = [];
let members = [];

async function loadBooks() {
  const q = $('#search').value.trim();
  books = await api(`/books${q ? `?q=${encodeURIComponent(q)}` : ''}`);
  $('#books-body').innerHTML = books.length
    ? books.map((b) => `
      <tr>
        <td class="title">${escapeHtml(b.title)}</td>
        <td>${escapeHtml(b.author)}</td>
        <td class="mono">${escapeHtml(b.isbn)}</td>
        <td class="num">${escapeHtml(b.year ?? '—')}</td>
        <td>${copiesMarks(b.copies_available, b.copies_total)}</td>
        <td><button class="link danger" data-delete-book="${b.id}">Supprimer</button></td>
      </tr>`).join('')
    : '<tr><td colspan="6" class="empty">Aucun livre</td></tr>';
}

async function loadMembers() {
  members = await api('/members');
  renderMembers();
}

function renderMembers() {
  const q = $('#member-search').value.trim().toLowerCase();
  const filtered = members.filter((m) =>
    m.name.toLowerCase().includes(q) || m.email.toLowerCase().includes(q)
  );
  $('#members-body').innerHTML = filtered.length
    ? filtered.map((m) => `
      <tr><td class="title">${escapeHtml(m.name)}</td><td class="muted">${escapeHtml(m.email)}</td><td>${m.active_loans} / 3</td></tr>`).join('')
    : `<tr><td colspan="3" class="empty">${q ? 'Aucun membre correspondant' : 'Aucun membre'}</td></tr>`;
}

async function loadLoans() {
  const loans = await api('/loans');
  const fees = loans.filter((l) => !l.returned_at).reduce((sum, l) => sum + l.late_fee, 0);
  $('#stat-fees').textContent = `${fees} DH`;
  $('#stat-fees').closest('.figure').classList.toggle('is-hot', fees > 0);
  $('#loans-body').innerHTML = loans.length
    ? loans.map((l) => {
      let status = '<span class="status">En cours</span>';
      if (l.returned_at) status = `<span class="status returned">Rendu le ${formatDate(l.returned_at)}</span>`;
      else if (l.overdue) status = `<span class="stamp">Retard · ${l.late_fee} DH</span>`;
      const late = l.overdue && !l.returned_at;
      const action = l.returned_at ? '' : `<button class="link" data-return-loan="${l.id}">Retourner</button>`;
      return `<tr>
        <td class="title">${escapeHtml(l.book_title)}</td><td>${escapeHtml(l.member_name)}</td>
        <td>${formatDate(l.borrowed_at)}</td><td${late ? ' class="late-date"' : ''}>${formatDate(l.due_at)}</td><td>${status}</td><td>${action}</td></tr>`;
    }).join('')
    : '<tr><td colspan="6" class="empty">Aucun emprunt</td></tr>';
}

async function fillLoanSelects() {
  const allBooks = await api('/books');
  $('#loan-member').innerHTML = members.map((m) => `<option value="${m.id}">${escapeHtml(m.name)}</option>`).join('');
  $('#loan-book').innerHTML = allBooks
    .map((b) => `<option value="${b.id}" ${b.copies_available ? '' : 'disabled'}>${escapeHtml(b.title)} (${b.copies_available} dispo.)</option>`)
    .join('');
}

async function refreshAll() {
  try {
    await Promise.all([loadStats(), loadBooks(), loadMembers(), loadLoans()]);
    await fillLoanSelects();
  } catch (err) {
    toast(err.message, 'error');
  }
}

function formData(form) {
  return Object.fromEntries(new window.FormData(form).entries());
}

function bindForm(selector, path, successMessage) {
  $(selector).addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api(path, { method: 'POST', body: formData(e.target) });
      if (selector !== '#form-loan') e.target.reset();
      toast(successMessage);
      await refreshAll();
    } catch (err) {
      toast(err.message, 'error');
    }
  });
}

bindForm('#form-book', '/books', 'Livre ajouté');
bindForm('#form-member', '/members', 'Membre inscrit');
bindForm('#form-loan', '/loans', 'Emprunt enregistré');

document.addEventListener('click', async (e) => {
  const tab = e.target.closest('[data-tab]');
  if (tab) {
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t === tab));
    document.querySelectorAll('.panel').forEach((p) => (p.hidden = p.id !== `panel-${tab.dataset.tab}`));
    return;
  }
  try {
    if (e.target.dataset.deleteBook) {
      await api(`/books/${e.target.dataset.deleteBook}`, { method: 'DELETE' });
      toast('Livre supprimé');
      await refreshAll();
    } else if (e.target.dataset.returnLoan) {
      const loan = await api(`/loans/${e.target.dataset.returnLoan}/return`, { method: 'POST' });
      toast(loan.late_fee ? `Livre rendu — pénalité : ${loan.late_fee} DH` : 'Livre rendu à temps');
      await refreshAll();
    }
  } catch (err) {
    toast(err.message, 'error');
  }
});

$('#member-search').addEventListener('input', renderMembers);

let searchTimer;
$('#search').addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => loadBooks().catch((err) => toast(err.message, 'error')), 250);
});

$('#today').textContent = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
api('/version').then((v) => ($('#version').textContent = `version ${v.version}`)).catch(() => {});
refreshAll();
