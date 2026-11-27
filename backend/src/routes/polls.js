const router = require('express').Router();
const db = require('../config/db');
const { auth, optionalAuth } = require('../middlewares/auth');
const { createPoll, updatePoll, getPublicResults } = require('../services/pollService');
const crypto = require('crypto');

const VISIBILITY = ['live', 'after_close'];

// Génère une clé privée aléatoire (8 caractères alphanum majuscules)
function genPrivateKey() {
  return crypto.randomBytes(4).toString('hex').toUpperCase();
}

// Valide et nettoie les données d'un sondage. Retourne { error } ou { data }.
function checkPoll(body) {
  const question = typeof body.question === 'string' ? body.question.trim() : '';
  if (!question) return { error: 'La question est requise.' };
  if (question.length > 500) return { error: 'La question est trop longue (500 caractères maximum).' };

  if (!Array.isArray(body.options) || body.options.some(o => typeof o !== 'string'))
    return { error: 'Propositions invalides.' };
  const options = body.options.map(o => o.trim());
  if (options.length < 2 || options.some(o => !o)) return { error: 'Au moins 2 propositions non vides sont requises.' };
  if (options.length > 10) return { error: '10 propositions maximum.' };
  if (options.some(o => o.length > 255)) return { error: 'Une proposition est trop longue (255 caractères maximum).' };
  if (new Set(options.map(o => o.toLowerCase())).size !== options.length)
    return { error: 'Les propositions doivent être différentes.' };

  const dateOnly = body.dateOnly === true || body.dateOnly === 1 || body.dateOnly === '1';

  const endTime = body.endTime;
  if (!endTime || Number.isNaN(new Date(endTime).getTime()) || new Date(endTime) <= new Date())
    return { error: 'La date de clôture doit être dans le futur.' };

  const resultsVisibility = body.resultsVisibility === undefined ? 'live' : body.resultsVisibility;
  if (!VISIBILITY.includes(resultsVisibility)) return { error: 'Mode de visibilité des résultats invalide.' };

  // Privacy
  const privacy = body.privacy === 'private' ? 'private' : 'public';

  return { data: { question, options, endTime, resultsVisibility, privacy, dateOnly } };
}

const isOwnerOrAdmin = (poll, user) => user && (poll.created_by === user.id || user.role === 'admin');
const notify = (req, payload) => req.app.get('io').emit('pollStatusChanged', payload);

// Créer (manuel ou après validation d'un sondage IA) — enregistré en brouillon
router.post('/', auth, async (req, res, next) => {
  try {
    const { error, data } = checkPoll(req.body);
    if (error) return res.status(400).json({ error });

    // Générer une clé privée si nécessaire
    const privateKey = data.privacy === 'private' ? genPrivateKey() : null;

    const id = await createPoll({
      ...data,
      userId: req.user.id,
      mode: req.body.mode === 'ai' ? 'ai' : 'manual',
      privateKey
    });
    res.status(201).json({ id, privateKey });
  } catch (e) { next(e); }
});

// Liste des sondages publiés ou clôturés (sondages privés non inclus sauf si l'utilisateur en est l'auteur)
router.get('/', optionalAuth, async (req, res, next) => {
  try {
    let rows;
    if (req.user) {
      [rows] = await db.query(
        `SELECT id, question, end_time, status, results_visibility,
                COALESCE(privacy,'public') AS privacy,
                COALESCE(date_only,0) AS date_only
         FROM polls
         WHERE status IN ('published','closed') AND (COALESCE(privacy,'public')='public' OR created_by=?)
         ORDER BY created_at DESC`, [req.user.id]);
    } else {
      [rows] = await db.query(
        `SELECT id, question, end_time, status, results_visibility,
                COALESCE(privacy,'public') AS privacy,
                COALESCE(date_only,0) AS date_only
         FROM polls
         WHERE status IN ('published','closed') AND COALESCE(privacy,'public')='public'
         ORDER BY created_at DESC`);
    }
    res.json(rows);
  } catch (e) { next(e); }
});

// Accès à un sondage privé via sa clé
router.get('/access/:key', optionalAuth, async (req, res, next) => {
  try {
    const [p] = await db.query(
      'SELECT id, question, end_time, status, results_visibility, privacy, date_only FROM polls WHERE private_key = ? AND status IN (\'published\',\'closed\')',
      [req.params.key.toUpperCase()]
    );
    if (!p[0]) return res.status(404).json({ error: 'Clé invalide ou sondage introuvable.' });
    res.json(p[0]);
  } catch (e) { next(e); }
});

// Mes sondages (brouillons compris) avec le nombre de votes
router.get('/mine', auth, async (req, res, next) => {
  try {
    const [rows] = await db.query(
      `SELECT p.*, (SELECT COUNT(*) FROM votes v WHERE v.poll_id = p.id) AS votes_count
       FROM polls p WHERE p.created_by = ? ORDER BY p.created_at DESC`, [req.user.id]);
    res.json(rows);
  } catch (e) { next(e); }
});

// Détail (+ mon vote s'il existe). Un brouillon n'est visible que par son auteur / un admin.
// Un sondage privé n'est visible que par son auteur, un admin, ou avec la clé privée (header X-Poll-Key)
router.get('/:id', optionalAuth, async (req, res, next) => {
  try {
    const [p] = await db.query('SELECT * FROM polls WHERE id = ?', [req.params.id]);
    const poll = p[0];
    if (!poll) return res.status(404).json({ error: 'Sondage introuvable.' });

    // Vérification brouillon
    if (poll.status === 'draft' && !isOwnerOrAdmin(poll, req.user))
      return res.status(404).json({ error: 'Sondage introuvable.' });

    // Vérification sondage privé
    if (poll.privacy === 'private' && !isOwnerOrAdmin(poll, req.user)) {
      const key = (req.headers['x-poll-key'] || '').toUpperCase();
      if (!key || key !== poll.private_key)
        return res.status(403).json({ error: 'Clé privée requise pour accéder à ce sondage.', requireKey: true });
    }

    const [opts] = await db.query('SELECT id, option_text FROM poll_options WHERE poll_id = ? ORDER BY id', [poll.id]);
    let myVote = null;
    if (req.user) {
      const [v] = await db.query('SELECT option_id FROM votes WHERE poll_id = ? AND user_id = ?', [poll.id, req.user.id]);
      myVote = v[0] ? v[0].option_id : null;
    }

    // Ne pas exposer la clé privée sauf à l'auteur / admin
    const safeKey = isOwnerOrAdmin(poll, req.user) ? poll.private_key : undefined;

    res.json({
      ...poll,
      private_key: safeKey,
      options: opts,
      my_vote: myVote,
      is_creator: req.user ? poll.created_by === req.user.id : false
    });
  } catch (e) { next(e); }
});

// Modifier (sondage non clôturé et sans aucun vote)
router.put('/:id', auth, async (req, res, next) => {
  try {
    const [p] = await db.query('SELECT * FROM polls WHERE id = ?', [req.params.id]);
    const poll = p[0];
    if (!poll) return res.status(404).json({ error: 'Sondage introuvable.' });
    if (!isOwnerOrAdmin(poll, req.user)) return res.status(403).json({ error: 'Modification non autorisée.' });
    if (poll.status === 'closed') return res.status(400).json({ error: 'Un sondage clôturé ne peut plus être modifié.' });

    const [[{ n }]] = await db.query('SELECT COUNT(*) AS n FROM votes WHERE poll_id = ?', [poll.id]);
    if (n > 0) return res.status(400).json({ error: 'Modification impossible : des votes ont déjà été enregistrés.' });

    const { error, data } = checkPoll(req.body);
    if (error) return res.status(400).json({ error });

    // Régénérer clé si on change le mode de confidentialité
    let privateKey = poll.private_key;
    if (data.privacy === 'private' && !poll.private_key) {
      privateKey = genPrivateKey();
    } else if (data.privacy === 'public') {
      privateKey = null;
    }

    await updatePoll(poll.id, { ...data, privateKey });
    notify(req, { pollId: poll.id, status: poll.status });
    res.json({ message: 'Sondage modifié.', privateKey });
  } catch (e) { next(e); }
});

// Publier (après validation)
router.patch('/:id/publish', auth, async (req, res, next) => {
  try {
    const [r] = await db.query(
      `UPDATE polls SET status='published'
       WHERE id=? AND status='draft' AND end_time > NOW() AND (created_by=? OR ?='admin')`,
      [req.params.id, req.user.id, req.user.role]);
    if (!r.affectedRows) return res.status(400).json({ error: 'Publication impossible (brouillon introuvable ou date de clôture dépassée).' });
    notify(req, { pollId: Number(req.params.id), status: 'published' });
    res.json({ message: 'Sondage publié.' });
  } catch (e) { next(e); }
});

// Supprimer
router.delete('/:id', auth, async (req, res, next) => {
  try {
    const [r] = await db.query('DELETE FROM polls WHERE id=? AND (created_by=? OR ?="admin")',
      [req.params.id, req.user.id, req.user.role]);
    if (!r.affectedRows) return res.status(403).json({ error: 'Suppression impossible.' });
    notify(req, { pollId: Number(req.params.id), status: 'deleted' });
    res.json({ message: 'Sondage supprimé.' });
  } catch (e) { next(e); }
});

// VOTER — le créateur du sondage ne peut pas voter
router.post('/:id/vote', auth, async (req, res, next) => {
  try {
    const pollId = Number(req.params.id);
    const optionId = Number(req.body.optionId);
    if (!Number.isInteger(pollId) || pollId < 1 || !Number.isInteger(optionId) || optionId < 1)
      return res.status(400).json({ error: 'Sondage ou proposition invalide.' });

    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();
      const [polls] = await conn.query(
        'SELECT status, end_time > NOW() AS is_open, created_by, privacy, private_key FROM polls WHERE id = ? FOR UPDATE',
        [pollId]
      );
      if (!polls[0]) {
        await conn.rollback();
        return res.status(404).json({ error: 'Sondage introuvable.' });
      }
      // Vérification : le créateur ne peut pas voter
      if (polls[0].created_by === req.user.id) {
        await conn.rollback();
        return res.status(403).json({ error: 'Le créateur du sondage ne peut pas voter.' });
      }
      if (polls[0].status !== 'published' || !polls[0].is_open) {
        await conn.rollback();
        return res.status(400).json({ error: 'Ce sondage est clôturé ou non publié.' });
      }
      // Vérification clé privée
      if (polls[0].privacy === 'private') {
        const key = (req.headers['x-poll-key'] || req.body.privateKey || '').toUpperCase();
        if (!key || key !== polls[0].private_key) {
          await conn.rollback();
          return res.status(403).json({ error: 'Clé privée invalide.' });
        }
      }

      const [options] = await conn.query(
        'SELECT id FROM poll_options WHERE id = ? AND poll_id = ?',
        [optionId, pollId]
      );
      if (!options[0]) {
        await conn.rollback();
        return res.status(400).json({ error: 'Proposition invalide pour ce sondage.' });
      }

      await conn.query(
        'INSERT INTO votes (poll_id, user_id, option_id) VALUES (?, ?, ?)',
        [pollId, req.user.id, optionId]
      );
      await conn.commit();
    } catch (e) {
      await conn.rollback();
      if (e.code === 'ER_DUP_ENTRY')
        return res.status(409).json({ error: 'Vous avez déjà voté pour ce sondage.' });
      throw e;
    } finally {
      conn.release();
    }

    const results = await getPublicResults(pollId);
    req.app.get('io').to('poll_' + pollId).emit('resultsUpdated', results);

    // Notifier le créateur du sondage qu'un vote vient d'arriver
    try {
      const [pollRow] = await db.query('SELECT question, created_by FROM polls WHERE id = ?', [pollId]);
      if (pollRow[0] && pollRow[0].created_by !== req.user.id) {
        await db.query(
          'INSERT INTO notifications (user_id, message, type) VALUES (?, ?, ?)',
          [pollRow[0].created_by, `Quelqu'un vient de voter sur « ${pollRow[0].question.slice(0, 80)} »`, 'vote']
        );
        req.app.get('io').to('user_' + pollRow[0].created_by).emit('newNotification');
      }
    } catch { /* notification non bloquante */ }

    res.status(201).json({ message: 'Vote enregistré.', results });
  } catch (e) { next(e); }
});

// Résultats (selon la règle de visibilité du sondage)
router.get('/:id/results', optionalAuth, async (req, res, next) => {
  try {
    // Vérifier accès sondage privé
    const [p] = await db.query('SELECT privacy, private_key, status, created_by FROM polls WHERE id = ?', [req.params.id]);
    if (!p[0] || p[0].status === 'draft') return res.status(404).json({ error: 'Sondage introuvable.' });
    if (p[0].privacy === 'private' && !isOwnerOrAdmin(p[0], req.user)) {
      const key = (req.headers['x-poll-key'] || '').toUpperCase();
      if (!key || key !== p[0].private_key)
        return res.status(403).json({ error: 'Clé privée requise.', requireKey: true });
    }
    res.json(await getPublicResults(req.params.id));
  } catch (e) { next(e); }
});

module.exports = router;
