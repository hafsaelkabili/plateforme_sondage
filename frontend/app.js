/* =====================================================
   PAGE SONDAGES — app.js
===================================================== */

const ICONS = {
  vote: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M9 12l2 2 4-4"/></svg>`,
  chart: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>`,
  edit: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`,
  trash: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>`,
  publish: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>`,
  lock: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`,
  key: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"/></svg>`,
  results: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12V7H5a2 2 0 0 1 0-4h14v4"/><path d="M3 5v14a2 2 0 0 0 2 2h16v-5"/><path d="M18 12a2 2 0 0 0 0 4h4v-4z"/></svg>`,
};

const CHART_COLORS = [
  '#4e79a7', '#f28e2b', '#e15759', '#76b7b2',
  '#59a14f', '#edc948', '#b07aa1', '#ff9da7',
  '#9c755f', '#bab0ac'
];

let socket = null;
let currentPoll = null;
let allPolls = [];
let filter = 'all';
let query = '';
let chartInstance = null;

const logged = Session.logged;

// Clés privées mémorisées en session par poll id
const privateKeys = {};

/* =====================================================
   INITIALISATION
===================================================== */

function init() {
  socket = io(logged ? { auth: { token: Session.token } } : {});

  socket.on('resultsUpdated', renderResults);
  socket.on('errorMessage', (m) => showMsg(m, 'danger'));
  socket.on('connect_error', () => showMsg('Connexion temps réel impossible. Rechargez la page.', 'danger'));
  socket.on('pollStatusChanged', () => { loadPolls(); });
  socket.on('pollClosed', (r) => {
    renderResults(r);
    if (r.pollId === currentPoll) {
      showMsg('Sondage clôturé : résultats définitifs.');
      openPoll(currentPoll);
    }
  });

  // Barre de recherche
  const input = document.getElementById('search');
  const box = document.getElementById('searchBox');
  input.addEventListener('input', () => {
    query = input.value;
    box.classList.toggle('has-text', input.value.length > 0);
    drawList();
  });
  document.getElementById('searchClear').addEventListener('click', () => {
    input.value = '';
    query = '';
    box.classList.remove('has-text');
    drawList();
    input.focus();
  });

  // Fermeture modal vote (fond + Escape)
  document.getElementById('pollModal').addEventListener('click', (e) => {
    if (e.target.id === 'pollModal') closePoll();
  });

  // Fermeture modal graphe (fond + Escape)
  document.getElementById('chartModal').addEventListener('click', (e) => {
    if (e.target.id === 'chartModal') closeChart();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closePoll();
      closeChart();
    }
  });

  loadPolls();
}

/* =====================================================
   CHARGEMENT DES SONDAGES
===================================================== */

async function loadPolls() {
  allPolls = await api('/api/polls');
  drawList();
}

/* =====================================================
   FILTRES
===================================================== */

function setFilter(f, btn) {
  filter = f;
  document.querySelectorAll('.filter-bar button')
    .forEach(b => b.classList.toggle('active', b === btn));
  drawList();
}

/* =====================================================
   GRILLE DE CARTES
===================================================== */

function drawList() {
  const grid = document.getElementById('grid');

  if (!allPolls.length) {
    grid.innerHTML = '<p class="note text-center" style="grid-column:1/-1">Aucun sondage pour le moment 🌸</p>';
    return;
  }

  const shown = allPolls.filter(p => {
    const matchFilter = filter === 'all'
      || (filter === 'published' && p.status === 'published')
      || (filter === 'closed' && p.status === 'closed');
    return matchFilter && startsWithQuery(p.question, query);
  });

  if (!shown.length) {
    grid.innerHTML = `<p class="no-match" style="grid-column:1/-1">${
      query.trim()
        ? `Aucun sondage ne commence par « ${esc(query.trim())} » 🌸`
        : 'Aucun sondage dans cette catégorie 🌸'
    }</p>`;
    return;
  }

  grid.innerHTML = shown.map(p => {
    const isOpen = p.status === 'published' && new Date(p.end_time) > new Date();
    const statusClass = isOpen ? 'published' : 'closed';
    const statusLabel = isOpen
      ? `${ICONS.vote} Ouvert`
      : `${ICONS.lock} Clôturé`;
    const endDisplay = p.date_only
      ? String(p.end_time).slice(0, 10)
      : esc(String(p.end_time).slice(0, 16));
    const votes = Number(p.votes_count) >= 0 ? `${Number(p.votes_count)} vote${Number(p.votes_count) > 1 ? 's' : ''}` : '';
    const privLabel = p.privacy === 'private'
      ? `<span class="poll-private-label">${ICONS.key} Privé</span>`
      : '';

    const actionLabel = isOpen ? `${ICONS.vote} Voter` : `${ICONS.results} Voir`;

    return `
      <article class="poll-card">
        <div class="poll-card-head">
          <span class="badge-status ${statusClass}">${statusLabel}</span>
          ${privLabel}
        </div>
        <p class="poll-card-q">${esc(p.question)}</p>
        <div class="poll-card-meta">
          <span>⏰ ${endDisplay}</span>
          ${votes ? `<span>🗳️ ${votes}</span>` : ''}
        </div>
        <div class="poll-card-actions">
          <button class="btn btn-primary" onclick="openPoll(${p.id})">${actionLabel}</button>
          <button class="btn btn-secondary" onclick="openChart(${p.id})">${ICONS.chart} Graphe</button>
        </div>
      </article>`;
  }).join('');
}

/* =====================================================
   MODAL DE VOTE
===================================================== */

async function openPoll(id, privateKey) {
  if (currentPoll && currentPoll !== id) socket.emit('leavePoll', currentPoll);
  currentPoll = id;

  const key = privateKey || privateKeys[id] || '';
  const headers = key ? { 'X-Poll-Key': key } : {};

  let p;
  try {
    p = await api('/api/polls/' + id, 'GET', undefined, headers);
  } catch (err) {
    if (err.message && err.message.toLowerCase().includes('clé')) {
      showPrivateKeyModal(id);
      return;
    }
    return;
  }

  if (p && p.requireKey) {
    showPrivateKeyModal(id);
    return;
  }

  if (key) privateKeys[id] = key;

  const open = p.status === 'published' && new Date(p.end_time) > new Date();
  const voted = p.my_vote !== null && p.my_vote !== undefined;
  const isCreator = p.is_creator === true;

  let note = '';
  if (!open) note = '<p class="poll-note">Ce sondage est clôturé.</p>';
  else if (isCreator) note = `<p class="poll-note">${ICONS.vote} Vous êtes le créateur de ce sondage et ne pouvez pas voter.</p>`;
  else if (voted) note = '<p class="poll-note">✅ Vous avez déjà voté pour ce sondage (votre choix est en surbrillance).</p>';
  else if (!logged) note = `<p class="poll-note">${ICONS.lock} <a href="login.html">Connectez-vous</a> pour voter.</p>`;

  const endDisplay = p.date_only
    ? String(p.end_time).slice(0, 10)
    : fmtDate(p.end_time);

  const keyDisplay = (p.private_key && p.privacy === 'private')
    ? `<div class="mt-2 private-key-info"><div class="private-key-box"><span>${ICONS.key} Clé privée :</span><code>${esc(p.private_key)}</code></div></div>`
    : '';

  document.getElementById('pollWindow').innerHTML = `
    <button class="poll-close" type="button" aria-label="Fermer" onclick="closePoll()">✕</button>
    <span class="badge-status poll-state ${open ? 'published' : 'closed'}">${open ? `${ICONS.vote} Ouvert` : `${ICONS.lock} Clôturé`}</span>
    ${p.privacy === 'private' ? `<span class="poll-private-label ms-2">${ICONS.key} Privé</span>` : ''}
    <h2>${esc(p.question)}</h2>
    <div class="poll-end">⏰ Clôture : ${esc(endDisplay)}
      ${p.results_visibility === 'after_close' ? ` · ${ICONS.lock} résultats visibles après la clôture` : ' · 📡 résultats en direct'}</div>
    ${keyDisplay}
    <div class="poll-options">${p.options.map(o => `
      <button class="poll-option ${p.my_vote === o.id ? 'chosen' : ''}"
        ${(open && !voted && !isCreator) ? '' : 'disabled'}
        onclick="vote(${id}, ${o.id})">${p.my_vote === o.id ? '✔ ' : ''}${esc(o.option_text)}</button>`).join('')}</div>
    ${note}
    <div id="results"></div>`;

  const modal = document.getElementById('pollModal');
  modal.classList.add('show');
  modal.setAttribute('aria-hidden', 'false');
  document.body.classList.add('modal-open');
  socket.emit('joinPoll', id);
}

function showPrivateKeyModal(pollId) {
  document.getElementById('pollWindow').innerHTML = `
    <button class="poll-close" type="button" aria-label="Fermer" onclick="closePoll()">✕</button>
    <div class="private-key-access">
      <div style="font-size:2rem;margin-bottom:12px">${ICONS.key}</div>
      <label>Ce sondage est privé. Entrez la clé d'accès :</label>
      <div class="pk-row">
        <input id="pkInput" class="form-control" placeholder="Ex : A1B2C3D4" maxlength="8" oninput="this.value=this.value.toUpperCase()">
        <button class="btn btn-primary" onclick="submitPrivateKey(${pollId})">Accéder</button>
      </div>
    </div>`;
  const modal = document.getElementById('pollModal');
  modal.classList.add('show');
  modal.setAttribute('aria-hidden', 'false');
  document.body.classList.add('modal-open');
}

function submitPrivateKey(pollId) {
  const key = document.getElementById('pkInput').value.trim().toUpperCase();
  if (!key) return;
  privateKeys[pollId] = key;
  openPoll(pollId, key);
}

function closePoll() {
  const modal = document.getElementById('pollModal');
  if (!modal.classList.contains('show')) return;
  modal.classList.remove('show');
  modal.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('modal-open');
  if (currentPoll) socket.emit('leavePoll', currentPoll);
  currentPoll = null;
}

/* =====================================================
   VOTE
===================================================== */

async function vote(pollId, optionId) {
  if (!logged) return (location.href = 'login.html');
  const key = privateKeys[pollId] || '';
  const headers = key ? { 'X-Poll-Key': key } : {};
  await api(`/api/polls/${pollId}/vote`, 'POST', { optionId, privateKey: key }, headers);
  showMsg('Vote enregistré ✅', 'success');
  openPoll(pollId, key);
}

/* =====================================================
   RÉSULTATS DANS LE MODAL DE VOTE
===================================================== */

function renderResults(r) {
  const box = document.getElementById('results');
  if (!box || r.pollId !== currentPoll) return;
  if (r.hidden) {
    box.innerHTML = `<p>${ICONS.lock} Les résultats seront visibles après la clôture du sondage.</p>`;
    return;
  }
  box.innerHTML = `<p>Total : ${r.total} vote(s)</p>` + r.options.map(o => `
    <div>${esc(o.text)} : ${o.votes} (${o.percent}%)
      <div class="progress mb-2"><div class="progress-bar" style="width:${o.percent}%"></div></div>
    </div>`).join('');
}

/* =====================================================
   MODAL GRAPHE
===================================================== */

async function openChart(id) {
  // Trouver la question du sondage pour le titre
  const poll = allPolls.find(p => p.id === id);
  const title = poll ? poll.question : 'Sondage';

  const modal = document.getElementById('chartModal');
  document.getElementById('chartTitle').textContent = title;

  // Afficher le modal
  modal.classList.add('show');
  modal.setAttribute('aria-hidden', 'false');
  document.body.classList.add('modal-open');

  // Détruire le graphe précédent
  if (chartInstance) {
    chartInstance.destroy();
    chartInstance = null;
  }

  // Charger les résultats
  let r;
  try {
    const key = privateKeys[id] || '';
    const headers = key ? { 'X-Poll-Key': key } : {};
    r = await api(`/api/polls/${id}/results`, 'GET', undefined, headers);
  } catch {
    showMsg('Impossible de charger les résultats.', 'danger');
    return;
  }

  if (!r || r.hidden) {
    document.getElementById('chartTitle').textContent = title + ' — résultats non disponibles';
    return;
  }

  const canvas = document.getElementById('chartCanvas');
  const labels = (r.options || []).map(o => o.text);
  const data = (r.options || []).map(o => Number(o.votes) || 0);
  const colors = labels.map((_, i) => CHART_COLORS[i % CHART_COLORS.length]);

  chartInstance = new Chart(canvas, {
    type: 'doughnut',
    data: {
      labels,
      datasets: [{
        data,
        backgroundColor: colors,
        borderColor: '#fff',
        borderWidth: 2,
        hoverOffset: 8
      }]
    },
    options: {
      responsive: true,
      plugins: {
        legend: {
          position: 'bottom',
          labels: {
            font: { family: "'Segoe UI', system-ui", size: 12 },
            color: '#5b3a47',
            padding: 14,
            boxWidth: 14,
            boxHeight: 14
          }
        },
        tooltip: {
          callbacks: {
            label: (ctx) => {
              const total = data.reduce((a, b) => a + b, 0);
              const pct = total > 0 ? Math.round((ctx.parsed / total) * 100) : 0;
              return ` ${ctx.parsed} vote${ctx.parsed > 1 ? 's' : ''} (${pct}%)`;
            }
          }
        }
      },
      animation: { duration: 500 }
    }
  });
}

function closeChart() {
  const modal = document.getElementById('chartModal');
  if (!modal.classList.contains('show')) return;
  modal.classList.remove('show');
  modal.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('modal-open');
  if (chartInstance) {
    chartInstance.destroy();
    chartInstance = null;
  }
}

/* =====================================================
   DÉMARRAGE
===================================================== */

init();
