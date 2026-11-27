// Visiteur : connexion d'abord, puis retour à la création
if (!Session.logged) location.href = 'login.html?next=' + encodeURIComponent('create.html' + location.search);

// "2026-11-20T18:30" -> "2026-11-20 18:30:00" (heure locale, comme MySQL)
const toSql = (v) => v.replace('T', ' ') + ':00';

// Pour date seule : on fixe l'heure à 23:59:59 du jour choisi
const toSqlDateOnly = (v) => v.slice(0, 10) + ' 23:59:00';

let mPicker = null, dPicker = null;

function initCalendar(el, dateOnly = false) {
  if (el._flatpickr) el._flatpickr.destroy();
  const opts = {
    locale: 'fr',
    enableTime: !dateOnly,
    time_24hr: true,
    minuteIncrement: 5,
    minDate: new Date(),
    dateFormat: dateOnly ? 'Y-m-d' : 'Y-m-d H:i',
    altInput: true,
    altFormat: dateOnly ? 'd/m/Y' : 'd/m/Y à H:i',
    disableMobile: true
  };
  return flatpickr(el, opts);
}

mPicker = initCalendar(document.getElementById('mend'), false);

// Basculer entre date seule et date+heure
function toggleDateMode(prefix) {
  const dateOnly = document.getElementById(prefix + 'DateOnly').checked;
  const endEl = document.getElementById(prefix + 'end');
  const label = document.getElementById('lbl-' + prefix + 'end-label');
  if (label) label.textContent = dateOnly ? 'Date de clôture' : 'Date et heure de clôture';
  if (prefix === 'm') {
    mPicker = initCalendar(endEl, dateOnly);
  } else {
    dPicker = initCalendar(endEl, dateOnly);
  }
}

function setMode(mode) {
  document.getElementById('chooser').style.display = 'none';
  document.getElementById('panelManual').style.display = mode === 'manual' ? 'block' : 'none';
  document.getElementById('panelAI').style.display = mode === 'ai' ? 'block' : 'none';
  document.getElementById('msg').style.display = 'none';
}

function backToChoice() {
  document.getElementById('chooser').style.display = 'block';
  document.getElementById('panelManual').style.display = 'none';
  document.getElementById('panelAI').style.display = 'none';
  document.getElementById('msg').style.display = 'none';
}

function onPrivacyChange(prefix) {
  const sel = document.getElementById(prefix + 'privacy');
  const info = document.getElementById(prefix + 'KeyInfo');
  if (sel && info) {
    info.style.display = sel.value === 'private' ? 'block' : 'none';
    if (sel.value === 'private') {
      info.innerHTML = `<span class="text-muted small">La clé privée sera générée après la création.</span>`;
    }
  }
}

function showPrivateKey(key, containerId) {
  const info = document.getElementById(containerId);
  if (!info) return;
  info.style.display = 'block';
  info.innerHTML = `
    <div class="private-key-box">
      <span>Clé privée :</span>
      <code id="generatedKey">${esc(key)}</code>
      <button class="btn btn-sm btn-secondary" onclick="copyKey('${esc(key)}')">Copier</button>
    </div>`;
}

function copyKey(key) {
  navigator.clipboard.writeText(key).then(() => showMsg('Clé copiée !', 'success'));
}

/* ===== Enregistrement commun (brouillon ou publication) ===== */
async function savePoll({ question, options, end, mode, visibility, privacy, dateOnly, publish }) {
  if (!end) return showMsg('Choisissez une date de clôture.', 'danger');
  const endTime = dateOnly ? toSqlDateOnly(end) : toSql(end);
  const data = await api('/api/polls', 'POST', {
    question, options, endTime, mode, resultsVisibility: visibility, privacy, dateOnly
  });
  const { id, privateKey } = data;

  if (publish) {
    await api(`/api/polls/${id}/publish`, 'PATCH');
    if (privateKey) {
      showPrivateKey(privateKey, 'mKeyInfo');
      document.getElementById('msg').style.display = 'block';
      document.getElementById('msg').textContent = 'Sondage publié avec succès !';
      document.getElementById('msg').className = 'alert alert-success mt-4';
      setTimeout(() => (location.href = 'mes-sondages.html'), 4000);
    } else {
      showMsg('Sondage publié avec succès !', 'success');
      setTimeout(() => (location.href = 'index.html'), 1200);
    }
  } else {
    showMsg('Brouillon enregistré.', 'success');
    if (privateKey) showPrivateKey(privateKey, 'mKeyInfo');
    setTimeout(() => (location.href = 'mes-sondages.html'), 1500);
  }
}

/* ===== Manuel ===== */
async function createManual(publish = true) {
  const options = document.getElementById('mopts').value.split('\n').map(s => s.trim()).filter(Boolean);
  const dateOnly = document.getElementById('mDateOnly').checked;
  await savePoll({
    question: document.getElementById('mq').value.trim(),
    options,
    end: document.getElementById('mend').value,
    mode: 'manual',
    visibility: document.getElementById('mvis').value,
    privacy: document.getElementById('mprivacy').value,
    dateOnly,
    publish
  });
}

/* ===== IA ===== */
async function generate(regenerate = false) {
  const theme = document.getElementById('theme').value.trim();
  if (theme.length < 3) return showMsg('Le thème doit comporter au moins 3 caractères.', 'danger');

  const btn = document.getElementById('genBtn');
  const preview = document.getElementById('preview');
  const previous = regenerate && document.getElementById('dq') ? document.getElementById('dq').value : '';

  btn.disabled = true;
  btn.textContent = 'Génération en cours...';
  preview.innerHTML = `<p class="note text-center mb-0">L'IA prépare votre sondage...</p>`;
  document.getElementById('msg').style.display = 'none';

  let draft;
  try {
    draft = await api('/api/ai/generate', 'POST', {
      theme,
      nbOptions: document.getElementById('nb').value,
      avoid: previous
    });
  } catch {
    preview.innerHTML = '';
    return;
  } finally {
    btn.disabled = false;
    btn.textContent = 'Générer le sondage';
  }

  preview.innerHTML = `
    <label class="form-label">Question (modifiable)</label>
    <input id="dq" class="form-control mb-2" maxlength="500" value="${esc(draft.question)}">
    <label class="form-label">Propositions</label>
    ${draft.options.map(o => `<input class="form-control mb-1 dopt" maxlength="255" value="${esc(o)}">`).join('')}
    <label class="mt-2 form-label">Visibilité des résultats</label>
    <select id="dvis" class="form-select form-control mb-2">
      <option value="live">📡 En direct (pendant le vote)</option>
      <option value="after_close">🔒 Seulement après la clôture</option>
    </select>
    <label class="mt-2 form-label">Confidentialité du sondage</label>
    <select id="dprivacy" class="form-select form-control mb-2" onchange="onPrivacyChange('d')">
      <option value="public">🌐 Public (visible par tous)</option>
      <option value="private">🔑 Privé (accès par clé uniquement)</option>
    </select>
    <div id="dKeyInfo" class="private-key-info" style="display:none"></div>
    <div class="form-check form-switch mb-2">
      <input class="form-check-input" type="checkbox" id="dDateOnly" onchange="toggleDateMode('d')">
      <label class="form-check-label" for="dDateOnly">Date seulement (sans heure précise)</label>
    </div>
    <label class="mt-2 form-label" id="lbl-dend-label">Date et heure de clôture</label>
    <input id="dend" type="text" class="form-control date-input mb-3" placeholder="Choisir la date et l'heure">
    <div class="d-flex gap-2 flex-wrap">
      <button class="btn btn-primary flex-fill" onclick="validateAI(true)">Créer et publier</button>
      <button class="btn btn-warning flex-fill" onclick="validateAI(false)">Enregistrer en brouillon</button>
      <button class="btn btn-secondary flex-fill" onclick="generate(true)">Régénérer</button>
    </div>`;
  dPicker = initCalendar(document.getElementById('dend'), false);
}

async function validateAI(publish = true) {
  const options = [...document.querySelectorAll('.dopt')].map(i => i.value.trim());
  const dateOnly = document.getElementById('dDateOnly').checked;
  await savePoll({
    question: document.getElementById('dq').value.trim(),
    options,
    end: document.getElementById('dend').value,
    mode: 'ai',
    visibility: document.getElementById('dvis').value,
    privacy: document.getElementById('dprivacy').value,
    dateOnly,
    publish
  });
}

// Arrivée depuis "IA intelligente" (accueil) : ouvre directement le mode IA
if (new URLSearchParams(location.search).get('mode') === 'ai') setMode('ai');
