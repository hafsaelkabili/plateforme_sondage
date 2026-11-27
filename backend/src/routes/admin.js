const router = require('express').Router();
const db = require('../config/db');
const { auth } = require('../middlewares/auth');
const { getPublicResults } = require('../services/pollService');

// Le rôle est relu en base (et non dans le token) : un admin rétrogradé perd l'accès immédiatement
async function adminOnly(req, res, next) {
  try {
    const [r] = await db.query('SELECT role FROM users WHERE id = ?', [req.user.id]);
    if (!r[0] || r[0].role !== 'admin')
      return res.status(403).json({ error: 'Accès réservé aux administrateurs.' });
    next();
  } catch (e) { next(e); }
}

router.use(auth, adminOnly);

router.get('/stats', async (req, res, next) => {
  try {
    const [[s]] = await db.query(
      `SELECT (SELECT COUNT(*) FROM users) AS users,
              (SELECT COUNT(*) FROM users WHERE role='admin') AS admins,
              (SELECT COUNT(*) FROM polls) AS polls,
              (SELECT COUNT(*) FROM polls WHERE status='published') AS open_polls,
              (SELECT COUNT(*) FROM polls WHERE status='closed') AS closed_polls,
              (SELECT COUNT(*) FROM polls WHERE status='draft') AS draft_polls,
              (SELECT COUNT(*) FROM polls WHERE creation_mode='ai') AS ai_polls,
              (SELECT COUNT(*) FROM votes) AS votes,
              (SELECT COUNT(*) FROM votes WHERE voted_at >= CURDATE()) AS votes_today`);
    // Les 5 sondages les plus votés
    const [top] = await db.query(
      `SELECT p.id, p.question, p.status, COUNT(v.id) AS votes_count
       FROM polls p LEFT JOIN votes v ON v.poll_id = p.id
       WHERE p.status <> 'draft'
       GROUP BY p.id, p.question, p.status
       ORDER BY votes_count DESC, p.created_at DESC LIMIT 5`);
    res.json({ ...s, top });
  } catch (e) { next(e); }
});

router.get('/users', async (req, res, next) => {
  try {
    const [rows] = await db.query(
      `SELECT u.id, u.username, u.email, u.role, u.created_at,
              (SELECT COUNT(*) FROM polls p WHERE p.created_by = u.id) AS polls_count,
              (SELECT COUNT(*) FROM votes v WHERE v.user_id = u.id) AS votes_count
       FROM users u ORDER BY u.created_at DESC`);
    res.json(rows);
  } catch (e) { next(e); }
});

router.patch('/users/:id/role', async (req, res, next) => {
  try {
    const { role } = req.body;
    if (!['user', 'admin'].includes(role)) return res.status(400).json({ error: 'Rôle invalide.' });
    if (Number(req.params.id) === req.user.id)
      return res.status(400).json({ error: 'Vous ne pouvez pas modifier votre propre rôle.' });
    const [r] = await db.query('UPDATE users SET role = ? WHERE id = ?', [role, req.params.id]);
    if (!r.affectedRows) return res.status(404).json({ error: 'Utilisateur introuvable.' });
    res.json({ message: 'Rôle mis à jour.' });
  } catch (e) { next(e); }
});

router.delete('/users/:id', async (req, res, next) => {
  try {
    if (Number(req.params.id) === req.user.id)
      return res.status(400).json({ error: 'Vous ne pouvez pas supprimer votre propre compte.' });
    const [r] = await db.query('DELETE FROM users WHERE id = ?', [req.params.id]);
    if (!r.affectedRows) return res.status(404).json({ error: 'Utilisateur introuvable.' });
    req.app.get('io').emit('pollStatusChanged', { status: 'deleted' });
    res.json({ message: 'Utilisateur supprimé.' });
  } catch (e) { next(e); }
});

router.get('/polls', async (req, res, next) => {
  try {
    const [rows] = await db.query(
      `SELECT p.id, p.question, p.status, p.end_time, p.created_at, p.creation_mode, p.results_visibility, p.privacy, p.private_key, p.date_only,
              u.username AS author,
              (SELECT COUNT(*) FROM poll_options o WHERE o.poll_id = p.id) AS options_count,
              (SELECT COUNT(*) FROM votes v WHERE v.poll_id = p.id) AS votes_count
       FROM polls p JOIN users u ON u.id = p.created_by ORDER BY p.created_at DESC`);
    res.json(rows);
  } catch (e) { next(e); }
});

// Clôturer immédiatement un sondage ouvert (modération)
router.patch('/polls/:id/close', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const [r] = await db.query("UPDATE polls SET status='closed' WHERE id=? AND status='published'", [id]);
    if (!r.affectedRows)
      return res.status(400).json({ error: 'Seul un sondage ouvert peut être clôturé.' });
    const io = req.app.get('io');
    io.to('poll_' + id).emit('pollClosed', await getPublicResults(id));
    io.emit('pollStatusChanged', { pollId: id, status: 'closed' });
    res.json({ message: 'Sondage clôturé.' });
  } catch (e) { next(e); }
});

module.exports = router;
