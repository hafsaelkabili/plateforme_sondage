const router = require('express').Router();
const db = require('../config/db');
const { auth } = require('../middlewares/auth');

router.use(auth);

// Récupérer toutes les notifications de l'utilisateur
router.get('/', async (req, res, next) => {
  try {
    const [rows] = await db.query(
      'SELECT id, message, type, is_read, created_at FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50',
      [req.user.id]
    );
    res.json(rows);
  } catch (e) { next(e); }
});

// Nombre de notifications non lues
router.get('/unread-count', async (req, res, next) => {
  try {
    const [[{ n }]] = await db.query(
      'SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND is_read = 0',
      [req.user.id]
    );
    res.json({ count: n });
  } catch (e) { next(e); }
});

// Marquer toutes les notifications comme lues
router.patch('/read-all', async (req, res, next) => {
  try {
    await db.query('UPDATE notifications SET is_read = 1 WHERE user_id = ?', [req.user.id]);
    res.json({ message: 'Toutes les notifications marquées comme lues.' });
  } catch (e) { next(e); }
});

// Marquer une notification spécifique comme lue
router.patch('/:id/read', async (req, res, next) => {
  try {
    await db.query('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
    res.json({ message: 'Notification lue.' });
  } catch (e) { next(e); }
});

// Supprimer une notification
router.delete('/:id', async (req, res, next) => {
  try {
    await db.query('DELETE FROM notifications WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
    res.json({ message: 'Notification supprimée.' });
  } catch (e) { next(e); }
});

// Supprimer toutes les notifications
router.delete('/', async (req, res, next) => {
  try {
    await db.query('DELETE FROM notifications WHERE user_id = ?', [req.user.id]);
    res.json({ message: 'Toutes les notifications supprimées.' });
  } catch (e) { next(e); }
});

module.exports = router;
