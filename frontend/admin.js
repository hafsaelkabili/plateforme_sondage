if (!Session.logged) location.href = 'login.html?next=admin.html';
else if (Session.user.role !== 'admin') location.href = 'index.html';

const myId = Session.user && Session.user.id;
let allUsers = [];
let allPolls = [];

/* ===== Onglets principaux ===== */
document.querySelectorAll('.ad-tab').forEach(btn => btn.addEventListener('click', () => {
  document.querySelectorAll('.ad-tab').forEach(b => b.classList.toggle('active', b === btn));
  document.querySelectorAll('.ad-pane').forEach(p => p.classList.toggle('active', p.id === 'pane-' + btn.dataset.tab));
}));

/* ===== Sous-onglets (3 sous 3) ===== */
document.querySelectorAll('.ad-subtab').forEach(btn => btn.addEventListener('click', () => {
  // Actif uniquement dans le panneau parent
  const parent = btn.closest('.ad-pane');
  parent.querySelectorAll('.ad-subtab').forEach(b => b.classList.toggle('active', b === btn));
  parent.querySelectorAll('.ad-subpane').forEach(p => p.classList.toggle('active', p.id === 'pane-' + btn.dataset.subtab));
}));

/* ===== Statistiques + vue d'ensemble ===== */
async function loadStats() {
  const s = await api('/api/admin/stats');

  document.getElementById('stats').innerHTML = [
    ['👥', s.users, 'Utilisateurs'],
    ['🛡️', s.admins, 'Administrateurs'],
    ['📋', s.polls, 'Sondages'],
    ['🟢', s.open_polls, 'Sondages ouverts'],
    ['🗳️', s.votes, 'Votes au total'],
    ['⚡', s.votes_today, "Votes aujourd'hui"]
  ].map(([i, n, l]) => `<div class="ad-stat"><span class="ad-stat-ico">${i}</span><div><strong>${n}</strong><small>${l}</small></div></div>`).join('');

  const max = Math.max(s.polls, 1);
  document.getElementById('breakdown').innerHTML = [
    ['🟢 Ouverts', s.open_polls],
    ['🔒 Clôturés', s.closed_polls],
    ['📝 Brouillons', s.draft_polls],
    ['✨ Créés avec l\'IA', s.ai_polls]
  ].map(([l, n]) => `
    <div class="ad-bar-row">
      <div class="ad-bar-label"><span>${l}</span><span>${n}</span></div>
      <div class="ad-bar"><i style="width:${Math.round((n / max) * 100)}%"></i></div>
    </div>`).join('');

  document.getElementById('top').innerHTML = s.top.length
    ? s.top.map((p, i) => `
      <div class="ad-top-item">
        <span class="ad-rank">${i + 1}</span>
        <span class="ad-top-q">${esc(p.question)}</span>
        <span class="ad-top-v">${p.votes_count} 🗳️</span>
      </div>`).join('')
    : '<p class="note mb-0">Aucun sondage publié pour le moment.</p>';

  // Sous-section 3 : activité (votes récents)
  renderRecentActivity(s);
}

function renderRecentActivity(s) {
  const el = document.getElementById('recent-activity');
  if (!el) return;
  const pctActive = s.polls > 0 ? Math.round((s.open_polls / s.polls) * 100) : 0;
  const avgVotes = s.polls > 0 ? Math.round((s.votes / s.polls) * 10) / 10 : 0;
  el.innerHTML = `
    <div class="ad-activity-grid">
      <div class="ad-act-item">
        <span class="ad-act-ico">⚡</span>
        <strong>${s.votes_today}</strong>
        <small>Votes aujourd'hui</small>
      </div>
      <div class="ad-act-item">
        <span class="ad-act-ico">📊</span>
        <strong>${avgVotes}</strong>
        <small>Votes / sondage (moyenne)</small>
      </div>
      <div class="ad-act-item">
        <span class="ad-act-ico">🟢</span>
        <strong>${pctActive}%</strong>
        <small>Sondages actifs</small>
      </div>
    </div>`;
}

/* ===== Utilisateurs ===== */
async function loadUsers() {
  allUsers = await api('/api/admin/users');
  document.getElementById('cUsers').textContent = allUsers.length;
  renderUsers();
  renderUsersAdmins();
  renderUsersNew();
}

function userRow(u, empty = false) {
  const me = u.id === myId;
  return `<tr>
    <td><div class="ad-user">${avatarHtml(u)}<div>${esc(u.username)}${me ? ' <span class="ad-you">(vous)</span>' : ''}<small>${esc(u.email)}</small></div></div></td>
    <td>
      <select class="form-select form-select-sm ad-role" ${me ? 'disabled' : ''} onchange="setRole(${u.id}, this.value)">
        <option value="user" ${u.role === 'user' ? 'selected' : ''}>Utilisateur</option>
        <option value="admin" ${u.role === 'admin' ? 'selected' : ''}>Administrateur</option>
      </select>
    </td>
    <td>${u.polls_count}</td>
    <td>${u.votes_count}</td>
    <td>${esc(fmtDate(u.created_at).slice(0, 10))}</td>
    <td><div class="ad-acts">${me ? '' : `<button class="btn btn-secondary btn-sm" onclick="delUser(${u.id})">🗑️ Supprimer</button>`}</div></td>
  </tr>`;
}

function renderUsers() {
  const q = document.getElementById('uSearch').value.trim().toLowerCase();
  const role = document.getElementById('uRole').value;
  const list = allUsers.filter(u =>
    (!role || u.role === role) &&
    (!q || u.username.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)));

  document.getElementById('users').innerHTML = list.length
    ? list.map(u => userRow(u)).join('')
    : '<tr><td colspan="6" class="ad-empty">Aucun utilisateur trouvé.</td></tr>';
}

// Sous-section 2 : administrateurs
function renderUsersAdmins() {
  const admins = allUsers.filter(u => u.role === 'admin');
  document.getElementById('users-admins-tbody').innerHTML = admins.length
    ? admins.map(u => userRow(u)).join('')
    : '<tr><td colspan="6" class="ad-empty">Aucun administrateur.</td></tr>';
}

// Sous-section 3 : utilisateurs récents (7 jours)
function renderUsersNew() {
  const weekAgo = Date.now() - 7 * 24 * 3600 * 1000;
  const recent = allUsers.filter(u => new Date(u.created_at).getTime() >= weekAgo);
  document.getElementById('users-new-tbody').innerHTML = recent.length
    ? recent.map(u => userRow(u)).join('')
    : '<tr><td colspan="6" class="ad-empty">Aucun nouvel utilisateur cette semaine.</td></tr>';
}

/* ===== Sondages ===== */
async function loadPolls() {
  allPolls = await api('/api/admin/polls');
  document.getElementById('cPolls').textContent = allPolls.length;
  renderPolls();
  renderPollsOpen();
  renderPollsPrivate();
}

function renderPolls() {
  const q = document.getElementById('pSearch').value.trim().toLowerCase();
  const st = document.getElementById('pStatus').value;
  const list = allPolls.filter(p =>
    (!st || p.status === st) &&
    (!q || p.question.toLowerCase().includes(q) || p.author.toLowerCase().includes(q)));

  document.getElementById('polls').innerHTML = list.length ? list.map(p => `<tr>
      <td class="q-cell">${esc(p.question)}${p.creation_mode === 'ai' ? ' <span class="ad-badge ai">✨ IA</span>' : ''}${p.privacy === 'private' ? ' <span class="ad-badge private">🔑 Privé</span>' : ''}</td>
      <td>${esc(p.author)}</td>
      <td><span class="ad-badge ${p.status}">${STATUS_LABEL[p.status]}</span></td>
      <td>${p.votes_count}</td>
      <td>${esc(p.date_only ? String(p.end_time).slice(0, 10) : fmtDate(p.end_time))}</td>
      <td><div class="ad-acts">
        ${p.status === 'published' ? `<button class="btn btn-warning btn-sm" onclick="closePoll(${p.id})">🔒 Clôturer</button>` : ''}
        <button class="btn btn-secondary btn-sm" onclick="delPoll(${p.id})">🗑️</button>
      </div></td>
    </tr>`).join('') : '<tr><td colspan="6" class="ad-empty">Aucun sondage trouvé.</td></tr>';
}

// Sous-section 2 : sondages ouverts
function renderPollsOpen() {
  const open = allPolls.filter(p => p.status === 'published');
  document.getElementById('polls-open-tbody').innerHTML = open.length ? open.map(p => `<tr>
      <td class="q-cell">${esc(p.question)}${p.creation_mode === 'ai' ? ' <span class="ad-badge ai">✨ IA</span>' : ''}</td>
      <td>${esc(p.author)}</td>
      <td>${p.votes_count}</td>
      <td>${esc(p.date_only ? String(p.end_time).slice(0, 10) : fmtDate(p.end_time))}</td>
      <td><div class="ad-acts">
        <button class="btn btn-warning btn-sm" onclick="closePoll(${p.id})">🔒 Clôturer</button>
      </div></td>
    </tr>`).join('') : '<tr><td colspan="5" class="ad-empty">Aucun sondage ouvert.</td></tr>';
}

// Sous-section 3 : sondages privés
function renderPollsPrivate() {
  const priv = allPolls.filter(p => p.privacy === 'private');
  document.getElementById('polls-private-tbody').innerHTML = priv.length ? priv.map(p => `<tr>
      <td class="q-cell">${esc(p.question)}</td>
      <td>${esc(p.author)}</td>
      <td><span class="ad-badge ${p.status}">${STATUS_LABEL[p.status]}</span></td>
      <td><code class="ad-key">${esc(p.private_key || '—')}</code></td>
      <td>${p.votes_count}</td>
      <td>${esc(p.date_only ? String(p.end_time).slice(0, 10) : fmtDate(p.end_time))}</td>
      <td><div class="ad-acts">
        ${p.status === 'published' ? `<button class="btn btn-warning btn-sm" onclick="closePoll(${p.id})">🔒 Clôturer</button>` : ''}
        <button class="btn btn-secondary btn-sm" onclick="delPoll(${p.id})">🗑️</button>
      </div></td>
    </tr>`).join('') : '<tr><td colspan="7" class="ad-empty">Aucun sondage privé.</td></tr>';
}

/* ===== Actions ===== */
async function setRole(id, role) {
  try {
    await api(`/api/admin/users/${id}/role`, 'PATCH', { role });
    showMsg('Rôle mis à jour ✅', 'success');
  } catch { /* message déjà affiché */ }
  refresh();
}

async function delUser(id) {
  if (!confirm('Supprimer cet utilisateur, ses sondages et ses votes ?')) return;
  await api('/api/admin/users/' + id, 'DELETE');
  showMsg('Utilisateur supprimé.', 'success');
  refresh();
}

async function closePoll(id) {
  if (!confirm('Clôturer ce sondage maintenant ? Les votes seront fermés.')) return;
  await api(`/api/admin/polls/${id}/close`, 'PATCH');
  showMsg('Sondage clôturé 🔒', 'success');
  refresh();
}

async function delPoll(id) {
  if (!confirm('Supprimer ce sondage et tous ses votes ?')) return;
  await api('/api/polls/' + id, 'DELETE');
  showMsg('Sondage supprimé.', 'success');
  refresh();
}

function refresh() { loadStats(); loadUsers(); loadPolls(); }

['uSearch', 'uRole'].forEach(id => document.getElementById(id).addEventListener('input', renderUsers));
['pSearch', 'pStatus'].forEach(id => document.getElementById(id).addEventListener('input', renderPolls));

if (Session.logged && Session.user.role === 'admin') refresh();
