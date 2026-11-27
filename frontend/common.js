
const Session = {
  get token() {
    return localStorage.getItem('token');
  },

  get user() {
    try {
      return JSON.parse(localStorage.getItem('user'));
    } catch {
      return null;
    }
  },

  save(token, user) {
    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify(user));
  },

  clear() {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
  },

  get logged() {
    return !!(this.token && this.user);
  }
};

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}

/* ===== Utilisateur ===== */

function displayName(u) {
  const n = `${u.first_name || ''} ${u.last_name || ''}`.trim();
  return n || u.username;
}

function initials(u) {
  const f = (u.first_name || '').trim();
  const l = (u.last_name || '').trim();

  if (f || l) {
    return ((f[0] || '') + (l[0] || '')).toUpperCase();
  }

  return (u.username || '?').slice(0, 2).toUpperCase();
}

function avatarHtml(u, cls = '') {
  return u.avatar
    ? `<img src="${esc(u.avatar)}" class="avatar ${cls}" alt="Photo de profil">`
    : `<span class="avatar ${cls}">${esc(initials(u))}</span>`;
}

/* ===== Messages ===== */

let msgTimer = null;

function showMsg(text, type = 'info') {
  const m = document.getElementById('msg');
  if (!m) return;

  const base = m.dataset.base || 'mt-4';

  m.className = 'alert alert-' + type + ' ' + base;
  m.textContent = text;
  m.style.display = 'block';

  clearTimeout(msgTimer);

  if (base.includes('toast')) {
    msgTimer = setTimeout(() => {
      m.style.display = 'none';
    }, 5000);
  }
}

/* ===== Libellés ===== */

const STATUS_LABEL = { draft: 'Brouillon', published: 'Ouvert', closed: 'Clôturé' };

function fmtDate(v) {
  return String(v || '').replace('T', ' ').slice(0, 16);
}

/* ===== API ===== */

async function api(url, method = 'GET', body, extraHeaders = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...extraHeaders
  };

  if (Session.token) {
    headers.Authorization = 'Bearer ' + Session.token;
  }

  let res;

  try {
    res = await fetch(url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined
    });
  } catch {
    showMsg('Serveur injoignable. Vérifiez que le serveur est démarré.', 'danger');
    throw new Error('Serveur injoignable');
  }

  let data = {};

  try {
    data = await res.json();
  } catch {
    // Réponse vide
  }

  if (res.status === 401 && Session.token) {
    Session.clear();
    showMsg('Session expirée, veuillez vous reconnecter.', 'danger');

    setTimeout(() => {
      location.href = 'login.html';
    }, 1500);

    throw new Error('Session expirée');
  }

  if (!res.ok) {
    showMsg(data.error || 'Une erreur est survenue.', 'danger');
    throw new Error(data.error || 'Erreur');
  }

  return data;
}

/* ===== Déconnexion ===== */

function logout() {
  Session.clear();
  location.href = 'accueil.html';
}

/* ===== Recherche : le sondage doit COMMENCER par les lettres tapées ===== */

function normText(s) {
  return String(s || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^[^a-z0-9]+/, '')
    .trim();
}

function startsWithQuery(text, query) {
  const q = normText(query);
  return !q || normText(text).startsWith(q);
}

/* ===== Notifications ===== */

let _notifications = [];
let _unreadCount = 0;

async function loadNotifications() {
  if (!Session.logged) return;
  try {
    _notifications = await api('/api/notifications');
    _unreadCount = _notifications.filter(n => !n.is_read).length;
    updateNotifBadge();
    renderNotifList();
  } catch { /* silencieux */ }
}

function updateNotifBadge() {
  const badge = document.getElementById('notif-badge');
  if (!badge) return;
  badge.textContent = _unreadCount > 9 ? '9+' : _unreadCount;
  badge.style.display = _unreadCount > 0 ? 'flex' : 'none';
}

function renderNotifList() {
  const list = document.getElementById('notif-list');
  if (!list) return;
  if (!_notifications.length) {
    list.innerHTML = `<p class="notif-empty">Aucune notification</p>`;
    return;
  }
  list.innerHTML = _notifications.map(n => `
    <div class="notif-item ${n.is_read ? '' : 'unread'}" data-id="${n.id}">
      <span class="notif-icon">${n.type === 'vote' ? '🗳️' : n.type === 'closed' ? '🔒' : 'ℹ️'}</span>
      <div class="notif-body">
        <p>${esc(n.message)}</p>
        <small>${esc(String(n.created_at).slice(0, 16))}</small>
      </div>
      <button class="notif-del" onclick="deleteNotif(${n.id})" title="Supprimer">✕</button>
    </div>`).join('');
}

async function markAllNotifsRead() {
  if (!Session.logged) return;
  try {
    await api('/api/notifications/read-all', 'PATCH');
    _notifications.forEach(n => n.is_read = true);
    _unreadCount = 0;
    updateNotifBadge();
    renderNotifList();
  } catch { /* silencieux */ }
}

async function deleteNotif(id) {
  try {
    await api('/api/notifications/' + id, 'DELETE');
    _notifications = _notifications.filter(n => n.id !== id);
    _unreadCount = _notifications.filter(n => !n.is_read).length;
    updateNotifBadge();
    renderNotifList();
  } catch { /* silencieux */ }
}

async function clearAllNotifs() {
  try {
    await api('/api/notifications', 'DELETE');
    _notifications = [];
    _unreadCount = 0;
    updateNotifBadge();
    renderNotifList();
  } catch { /* silencieux */ }
}

/* ===== Navigation commune (même menu sur toutes les pages) ===== */

function renderNav() {
  const bar = document.getElementById('topbar');
  if (!bar) return;

  bar.classList.add('topbar');

  const page = location.pathname.split('/').pop() || 'accueil.html';
  const logged = Session.logged;
  const isAdmin = logged && Session.user.role === 'admin';

  const link = (href, label, active = false) =>
    `<a href="${href}" class="nb-link ${active ? 'active' : ''}">${label}</a>`;

  const links = [
    link('/accueil.html', 'Accueil', page === 'accueil.html'),
    link('/index.html', 'Sondages', page === 'index.html'),
    link('/results.html', 'Résultats en direct', page === 'results.html'),
    logged ? link('/mes-sondages.html', 'Mes sondages', page === 'mes-sondages.html') : '',
    `<div class="nb-drop">
       <button type="button" class="nb-link nb-drop-btn" aria-haspopup="true" aria-expanded="false">Découvrir <span class="nb-caret">▾</span></button>
       <div class="nb-drop-menu">
         <a href="/accueil.html#apropos">💡 À propos</a>
         <a href="/accueil.html#fonctionnalites">✨ Fonctionnalités</a>
         <a href="/accueil.html#contact">✉️ Contact</a>
       </div>
     </div>`
  ].join('');

  let actions;

  if (logged) {
    const u = Session.user;
    actions = `
      <a href="/create.html" class="nb-btn nb-btn-primary"><span class="nb-plus">+</span> Créer un sondage</a>

      <!-- Cloche notifications -->
      <div class="nb-drop nb-notif-drop">
        <button type="button" class="nb-notif-btn nb-drop-btn" aria-haspopup="true" aria-expanded="false" title="Notifications" onclick="loadNotifications()">
          🔔<span id="notif-badge" class="notif-badge" style="display:none">0</span>
        </button>
        <div class="nb-drop-menu nb-drop-right notif-panel">
          <div class="notif-panel-head">
            <strong>Notifications</strong>
            <div class="notif-head-actions">
              <button type="button" class="notif-action-btn" onclick="markAllNotifsRead()">Tout marquer comme lu</button>
              <button type="button" class="notif-action-btn notif-clear-btn" onclick="clearAllNotifs()">Effacer tout</button>
            </div>
          </div>
          <div id="notif-list" class="notif-list">
            <p class="notif-empty">Aucune notification</p>
          </div>
        </div>
      </div>

      <!-- Menu utilisateur -->
      <div class="nb-drop nb-user-drop">
        <button type="button" class="nb-user nb-drop-btn" aria-haspopup="true" aria-expanded="false" title="Mon compte">
          ${avatarHtml(u)}
          <span class="nb-user-name">${esc(displayName(u))}</span>
          <span class="nb-caret">▾</span>
        </button>
        <div class="nb-drop-menu nb-drop-right">
          <div class="nb-drop-head">
            <strong>${esc(displayName(u))}</strong>
            <small>${isAdmin ? '🛡️ Administrateur' : 'Utilisateur'}</small>
          </div>
          <a href="/profile.html">👤 Mon profil</a>
          <a href="/mes-sondages.html">🗂️ Mes sondages</a>
          ${isAdmin ? `<a href="/admin.html" class="${page === 'admin.html' ? 'active' : ''}">🛡️ Administration</a>` : ''}
          <button type="button" class="nb-logout" onclick="logout()">🚪 Déconnexion</button>
        </div>
      </div>`;
  } else {
    actions = `
      <a href="/login.html" class="nb-btn nb-btn-outline">Connexion</a>
      <a href="/register.html" class="nb-btn nb-btn-primary">S'inscrire</a>`;
  }

  bar.innerHTML = `
    <div class="container nb">
      <a href="/accueil.html" class="nb-brand" title="Accueil">
        <img src="/images/logo.jpg" class="nb-logo" alt="Logo Sondage">
      </a>
      <button class="nb-burger" type="button" aria-label="Ouvrir le menu" aria-expanded="false">☰</button>
      <div class="nb-panel">
        <nav class="nb-links" aria-label="Navigation principale">${links}</nav>
        <div class="nb-actions">${actions}</div>
      </div>
    </div>`;

  const burger = bar.querySelector('.nb-burger');
  burger.addEventListener('click', () => {
    const open = bar.classList.toggle('open');
    burger.setAttribute('aria-expanded', open);
    burger.textContent = open ? '✕' : '☰';
  });

  // Menus déroulants
  const drops = [...bar.querySelectorAll('.nb-drop')];
  const closeDrops = (except) => drops.forEach(d => {
    if (d === except) return;
    d.classList.remove('open');
    const btn = d.querySelector('.nb-drop-btn');
    if (btn) btn.setAttribute('aria-expanded', 'false');
  });
  drops.forEach(d => {
    const btn = d.querySelector('.nb-drop-btn');
    if (!btn) return;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      closeDrops(d);
      const open = d.classList.toggle('open');
      btn.setAttribute('aria-expanded', open);
    });
  });
  document.addEventListener('click', () => closeDrops());
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDrops(); });
  bar.querySelectorAll('.nb-drop-menu a, .nb-link[href]').forEach(a =>
    a.addEventListener('click', () => bar.classList.remove('open')));

  // Charger les notifications au démarrage
  if (Session.logged) {
    loadNotifications();
    // Socket : écouter les nouvelles notifications (si socket.io disponible)
    if (typeof io !== 'undefined') {
      const notifSocket = io({ auth: { token: Session.token } });
      notifSocket.on('newNotification', () => {
        loadNotifications();
      });
    }
  }
}

/* ===== Pied de page commun ===== */

function renderFooter() {
  const f = document.getElementById('sitefooter');
  if (!f) return;
  f.className = 'landing-footer';
  f.innerHTML = `
    <a href="/accueil.html">♡ Sondage</a>
    <p>© 2026 Sondage - Tous droits réservés.</p>
    <small>Une plateforme intelligente de vote et de sondage en ligne.</small>`;
}

document.addEventListener('DOMContentLoaded', () => {
  renderNav();
  renderFooter();
});
