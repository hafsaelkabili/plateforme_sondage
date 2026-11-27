
/* =========================================
   PAGE RESULTATS EN TEMPS REEL
========================================= */



const socket = io(
    Session.logged
        ? { auth: { token: Session.token } }
        : {}
);

const state = {};
const charts = {}; // Chart.js instances par poll id

let filter = 'all';
let query = '';

// Palette de couleurs visibles et variées
const CHART_COLORS = [
  '#4e79a7', '#f28e2b', '#e15759', '#76b7b2',
  '#59a14f', '#edc948', '#b07aa1', '#ff9da7',
  '#9c755f', '#bab0ac'
];

/* =========================================
   CONNEXION SOCKET.IO
========================================= */

const liveEl = document.getElementById('live');

socket.on('connect', () => {
    liveEl.className = 'live-badge on';
    liveEl.textContent = '● En direct';
});

socket.on('disconnect', () => {
    liveEl.className = 'live-badge off';
    liveEl.textContent = '● Hors ligne';
});

socket.on('errorMessage', (m) => showMsg(m, 'danger'));

let reloadTimer = null;
socket.on('pollStatusChanged', () => {
    clearTimeout(reloadTimer);
    reloadTimer = setTimeout(loadResults, 300);
});

socket.on('connect_error', () => {
    liveEl.className = 'live-badge off';
    liveEl.textContent = '● Erreur de connexion';
});

/* =========================================
   FILTRES
========================================= */

function setFilter(f, btn) {
    filter = f;
    document.querySelectorAll('.filter-bar button')
        .forEach(b => { b.classList.toggle('active', b === btn); });
    applyFilter();
}

function applyFilter() {
    let shown = 0;
    Object.keys(state).forEach(id => {
        const el = document.getElementById('poll-' + id);
        if (!el) return;
        const visible =
            (filter === 'all' || state[id].status === filter) &&
            startsWithQuery(state[id].question, query);
        el.style.display = visible ? '' : 'none';
        if (visible) shown++;
    });

    const grid = document.getElementById('grid');
    let empty = document.getElementById('noMatch');
    if (Object.keys(state).length && shown === 0) {
        if (!empty) {
            empty = document.createElement('p');
            empty.id = 'noMatch';
            empty.className = 'no-match';
            grid.appendChild(empty);
        }
        empty.textContent = query.trim()
            ? `Aucun sondage ne commence par « ${query.trim()} » 🌸`
            : 'Aucun sondage dans cette catégorie 🌸';
    } else if (empty) {
        empty.remove();
    }
}

/* =========================================
   BARRE DE RECHERCHE
========================================= */

const searchInput = document.getElementById('search');
const searchBox = document.getElementById('searchBox');

searchInput.addEventListener('input', () => {
    query = searchInput.value;
    searchBox.classList.toggle('has-text', query.length > 0);
    applyFilter();
});

document.getElementById('searchClear').addEventListener('click', () => {
    searchInput.value = '';
    query = '';
    searchBox.classList.remove('has-text');
    applyFilter();
    searchInput.focus();
});

/* =========================================
   CREATION DES CARTES
========================================= */

function cardHtml(p) {
    const status = p.status === 'published' ? 'published' : 'closed';
    // Affichage date : date seule ou date+heure
    const endDisplay = p.date_only ? String(p.end_time).slice(0, 10) : esc(String(p.end_time).slice(0, 16));

    return `
        <article class="res-card" id="poll-${p.id}">
            <div class="res-head">
                <span class="badge-status ${status}" id="badge-${p.id}">
                    ${status === 'published' ? 'Ouvert' : 'Clôturé'}
                </span>
                <small class="poll-date">⏰ ${endDisplay}</small>
            </div>
            <h3 class="res-q">${esc(p.question)}</h3>
            <div class="res-total" id="total-${p.id}">Chargement...</div>
            <div id="bars-${p.id}"></div>
            <div class="res-chart-wrap" id="chart-wrap-${p.id}" style="display:none">
              <canvas id="chart-${p.id}" height="220"></canvas>
            </div>
        </article>
    `;
}

/* =========================================
   ANIMATION NOUVEAU VOTE
========================================= */

function flash(id) {
    const el = document.getElementById('poll-' + id);
    if (!el) return;
    el.classList.remove('flash');
    void el.offsetWidth;
    el.classList.add('flash');
}

/* =========================================
   GRAPHE (Chart.js doughnut)
========================================= */

function drawChart(pollId, options, total) {
    const wrap = document.getElementById('chart-wrap-' + pollId);
    const canvas = document.getElementById('chart-' + pollId);
    if (!wrap || !canvas) return;

    if (total === 0) {
        wrap.style.display = 'none';
        return;
    }
    wrap.style.display = 'block';

    const labels = options.map(o => o.text);
    const data = options.map(o => Number(o.votes) || 0);
    const colors = options.map((_, i) => CHART_COLORS[i % CHART_COLORS.length]);

    if (charts[pollId]) {
        charts[pollId].data.labels = labels;
        charts[pollId].data.datasets[0].data = data;
        charts[pollId].data.datasets[0].backgroundColor = colors;
        charts[pollId].update('active');
    } else {
        charts[pollId] = new Chart(canvas, {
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
}

/* =========================================
   AFFICHAGE DES RESULTATS
========================================= */

function draw(r) {
    if (!r || !state[r.pollId]) return;

    if (r.hidden) {
        const t = document.getElementById('total-' + r.pollId);
        const b = document.getElementById('bars-' + r.pollId);
        const w = document.getElementById('chart-wrap-' + r.pollId);
        if (t) t.innerHTML = '🔒 Résultats visibles après la clôture';
        if (b) b.innerHTML = (r.options || []).map(o => `
            <div class="res-row"><div class="res-line"><span>${esc(o.text)}</span><span>—</span></div></div>`).join('');
        if (w) w.style.display = 'none';
        return;
    }

    const total = Number(r.total) || 0;
    const options = Array.isArray(r.options) ? r.options : [];
    const s = state[r.pollId];

    const totalEl = document.getElementById('total-' + r.pollId);
    const barsEl = document.getElementById('bars-' + r.pollId);
    if (!totalEl || !barsEl) return;

    const max = Math.max(0, ...options.map(o => Number(o.votes) || 0));

    totalEl.innerHTML = `<strong>${total}</strong> vote${total > 1 ? 's' : ''}`;

    barsEl.innerHTML = options.map(o => {
        const votes = Number(o.votes) || 0;
        const percent = total > 0 ? Math.round((votes / total) * 10000) / 100 : 0;
        const lead = total > 0 && votes === max;
        return `
            <div class="res-row">
                <div class="res-line">
                    <span>${lead ? '🏆 ' : ''}${esc(o.text)}</span>
                    <span><b>${votes}</b> · ${percent}%</span>
                </div>
                <div class="progress">
                    <div class="progress-bar" style="width:${percent}%"></div>
                </div>
            </div>`;
    }).join('');

    // Mettre à jour le graphe
    drawChart(r.pollId, options, total);

    if (s.total !== undefined && total > s.total) flash(r.pollId);
    s.total = total;
}

/* =========================================
   EVENEMENTS TEMPS REEL
========================================= */

socket.on('resultsUpdated', (r) => { draw(r); });

socket.on('pollClosed', (r) => {
    const s = state[r.pollId];
    if (s) {
        s.status = 'closed';
        const badge = document.getElementById('badge-' + r.pollId);
        if (badge) { badge.className = 'badge-status closed'; badge.textContent = 'Clôturé'; }
    }
    draw(r);
    applyFilter();
    showMsg('Un sondage vient de se clôturer. Résultats définitifs.', 'success');
});

/* =========================================
   CHARGEMENT DES SONDAGES
========================================= */

async function loadResults() {
    const grid = document.getElementById('grid');

    // Détruire les anciens graphes
    Object.keys(charts).forEach(id => { try { charts[id].destroy(); } catch {} delete charts[id]; });
    Object.keys(state).forEach(k => delete state[k]);

    try {
        const polls = await api('/api/polls');

        if (!Array.isArray(polls) || polls.length === 0) {
            grid.innerHTML = '<p class="note text-center empty">Aucun sondage disponible pour le moment 🌸</p>';
            return;
        }

        grid.innerHTML = polls.map(p => {
            state[p.id] = { status: p.status, question: p.question, total: undefined };
            return cardHtml(p);
        }).join('');

        for (const p of polls) {
            try {
                const result = await api('/api/polls/' + p.id + '/results');
                draw(result);
                socket.emit('joinPoll', p.id);
            } catch (error) {
                const bars = document.getElementById('bars-' + p.id);
                if (bars) bars.innerHTML = '<p class="note">Impossible de charger les résultats.</p>';
            }
        }

        applyFilter();
    } catch (error) {
        grid.innerHTML = '<p class="text-danger text-center">Impossible de charger les sondages. Vérifiez votre connexion au serveur.</p>';
    }
}

/* =========================================
   INITIALISATION
========================================= */

loadResults();
