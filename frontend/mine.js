if (!Session.logged) location.href = 'login.html?next=mes-sondages.html';

const ICONS = {
  chart:   `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>`,
  edit:    `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`,
  trash:   `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>`,
  publish: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>`,
  lock:    `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`,
  key:     `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"/></svg>`,
  results: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>`,
};

let polls = [];
let editingId = null;
let mineFilter = 'all';
let mineQuery = '';

const toSql = (v) => v.replace('T', ' ') + ':00';
const toSqlDateOnly = (v) => v.slice(0, 10) + ' 23:59:00';

async function load() {
  polls = await api('/api/polls/mine');
  draw();
}

function draw() {
  const box = document.getElementById('mine');
  const q = mineQuery.trim().toLowerCase();

  const filtered = polls.filter(p => {
    if (q && !p.question.toLowerCase().includes(q)) return false;
    if (mineFilter === 'all') return true;
    if (mineFilter === 'draft') return p.status === 'draft';
    if (mineFilter === 'published') return p.status === 'published' || p.status === 'closed';
    if (mineFilter === 'open') return p.status === 'published' && new Date(p.end_time) > new Date();
    if (mineFilter === 'closedOnly') return p.status === 'closed';
    return true;
  });

  if (!filtered.length) {
    box.innerHTML = '<p class="note text-center">Aucun sondage trouvé 🌸</p>';
    return;
  }

  box.innerHTML = filtered.map(p => {
    const votes = Number(p.votes_count) || 0;
    // Le bouton modifier s'affiche pour les sondages publiés (sans votes) ET les brouillons
    // Mais il ne permet de changer que la date — donc on l'affiche tant que le sondage n'est pas clôturé
    const canEdit = p.status !== 'closed';

    return `
      <article class="mine-card">
        <div class="mine-head">
          <span class="badge-status ${p.status}">${STATUS_LABEL[p.status]}</span>
          <small class="poll-date">${p.creation_mode === 'ai' ? '✨ IA' : '✍️ Manuel'}</small>
        </div>
        <h3 class="mine-q">${esc(p.question)}</h3>
        <div class="mine-meta">
          <span>🗳️ ${votes} vote${votes > 1 ? 's' : ''}</span>
          <span>⏰ ${esc(p.date_only ? String(p.end_time).slice(0,10) : fmtDate(p.end_time))}</span>
          <span>${p.results_visibility === 'after_close' ? `${ICONS.lock} résultats après clôture` : '📡 résultats en direct'}</span>
          ${p.privacy === 'private' ? `<span class="poll-private-label">${ICONS.key} Privé${p.private_key ? ' — Clé : <strong>' + esc(p.private_key) + '</strong>' : ''}</span>` : ''}
        </div>
        <div class="mine-actions">
          ${p.status === 'draft' ? `<button class="btn btn-primary btn-sm" onclick="publish(${p.id})">${ICONS.publish} Publier</button>` : ''}
          ${canEdit ? `<button class="btn btn-warning btn-sm" onclick="openEdit(${p.id})">${ICONS.edit} Modifier la date</button>` : ''}
          ${p.status !== 'draft' ? `<a class="btn btn-success btn-sm" href="results.html">${ICONS.results} Résultats</a>` : ''}
          <button class="btn btn-secondary btn-sm" onclick="removePoll(${p.id})">${ICONS.trash} Supprimer</button>
        </div>
      </article>`;
  }).join('');
}

/* ===== Filtres principaux ===== */
document.querySelectorAll('.mine-filter').forEach(btn => {
  btn.addEventListener('click', () => {
    mineFilter = btn.dataset.filter;
    // Activer le bon bouton principal
    document.querySelectorAll('.mine-filter').forEach(b => b.classList.toggle('active', b === btn));
    // Afficher/masquer le bloc de sous-filtres
    const showSub = mineFilter === 'published' || mineFilter === 'open' || mineFilter === 'closedOnly';
    document.getElementById('mineSubfilters').style.display = showSub ? 'flex' : 'none';
    draw();
  });
});

/* ===== Sous-filtres (Ouverts / Clôturés) ===== */
document.querySelectorAll('.mine-subfilter').forEach(btn => {
  btn.addEventListener('click', () => {
    mineFilter = btn.dataset.filter;
    document.querySelectorAll('.mine-subfilter').forEach(b => b.classList.toggle('active', b === btn));
    draw();
  });
});

/* ===== Recherche ===== */
document.getElementById('mineSearch').addEventListener('input', e => {
  mineQuery = e.target.value;
  draw();
});

async function publish(id) {
  await api(`/api/polls/${id}/publish`, 'PATCH');
  showMsg('Sondage publié ✅', 'success');
  load();
}

async function removePoll(id) {
  if (!confirm('Supprimer définitivement ce sondage et ses votes ?')) return;
  await api(`/api/polls/${id}`, 'DELETE');
  showMsg('Sondage supprimé.', 'success');
  load();
}

/* ===== Modification (date uniquement) ===== */
async function openEdit(id) {
  const p = await api('/api/polls/' + id);
  editingId = id;
  // Stocke les données existantes pour les renvoyer telles quelles
  editingData = {
    question: p.question,
    options: p.options.map(o => o.option_text),
    resultsVisibility: p.results_visibility,
    privacy: p.privacy || 'public',
  };
  document.getElementById('eDateOnly').checked = !!p.date_only;
  endPicker = initEndPicker(!!p.date_only);
  endPicker.setDate(String(p.end_time).slice(0, p.date_only ? 10 : 16), false);
  const m = document.getElementById('editModal');
  m.classList.add('show');
  m.setAttribute('aria-hidden', 'false');
  document.body.classList.add('modal-open');
}

let editingData = {};

let endPicker = null;
function initEndPicker(dateOnly) {
  const el = document.getElementById('eend');
  if (el._flatpickr) el._flatpickr.destroy();
  return flatpickr(el, {
    locale: 'fr',
    enableTime: !dateOnly,
    time_24hr: true,
    minuteIncrement: 5,
    minDate: new Date(),
    dateFormat: dateOnly ? 'Y-m-d' : 'Y-m-d H:i',
    altInput: true,
    altFormat: dateOnly ? 'd/m/Y' : 'd/m/Y à H:i',
    disableMobile: true
  });
}
endPicker = initEndPicker(false);

function toggleEditDateMode() {
  const dateOnly = document.getElementById('eDateOnly').checked;
  const label = document.getElementById('lbl-eend');
  if (label) label.textContent = dateOnly ? 'Date de clôture' : 'Date et heure de clôture';
  const current = document.getElementById('eend').value;
  endPicker = initEndPicker(dateOnly);
  if (current) endPicker.setDate(current.slice(0, dateOnly ? 10 : 16), false);
}

function closeEdit() {
  const m = document.getElementById('editModal');
  m.classList.remove('show');
  m.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('modal-open');
  editingId = null;
}

/* saveEdit : renvoie tout mais seule la date change */
async function saveEdit() {
  const dateOnly = document.getElementById('eDateOnly').checked;
  const end = document.getElementById('eend').value;
  if (!end) return showMsg('Choisissez une date de clôture.', 'danger');
  const endTime = dateOnly ? toSqlDateOnly(end) : toSql(end);
  await api('/api/polls/' + editingId, 'PUT', {
    question: editingData.question,
    options: editingData.options,
    endTime,
    resultsVisibility: editingData.resultsVisibility,
    privacy: editingData.privacy,
    dateOnly
  });
  closeEdit();
  showMsg('Date de clôture mise à jour ✅', 'success');
  load();
}

document.getElementById('editModal').addEventListener('click', (e) => {
  if (e.target.id === 'editModal') closeEdit();
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeEdit(); });

const socket = io({ auth: { token: Session.token } });
socket.on('pollStatusChanged', load);

load();
