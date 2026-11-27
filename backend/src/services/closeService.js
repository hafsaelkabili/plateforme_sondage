const cron = require('node-cron');
const db = require('../config/db');
const { getPublicResults } = require('./pollService');

// Vérification côté serveur toutes les 15 s, indépendante des notifications.
function startAutoClose(io) {
  cron.schedule('*/15 * * * * *', async () => {
    try {
      const [rows] = await db.query("SELECT id FROM polls WHERE status='published' AND end_time <= NOW()");
      for (const { id } of rows) {
        // La condition est répétée dans UPDATE pour éviter une double clôture
        // si plusieurs vérifications se chevauchent.
        const [updated] = await db.query(
          "UPDATE polls SET status='closed' WHERE id=? AND status='published' AND end_time <= NOW()",
          [id]
        );
        if (!updated.affectedRows) continue;

        // Les résultats détaillés sont réservés aux participants de cette room.
        io.to('poll_' + id).emit('pollClosed', await getPublicResults(id));
        // Notification de liste : elle ne contient aucune donnée de vote.
        io.emit('pollStatusChanged', { pollId: id, status: 'closed' });

        // Notifier le créateur de la clôture automatique
        try {
          const [pollRow] = await db.query('SELECT question, created_by FROM polls WHERE id = ?', [id]);
          if (pollRow[0]) {
            await db.query(
              'INSERT INTO notifications (user_id, message, type) VALUES (?, ?, ?)',
              [pollRow[0].created_by, `Votre sondage « ${pollRow[0].question.slice(0, 80)} » vient d'être clôturé automatiquement.`, 'closed']
            );
            io.to('user_' + pollRow[0].created_by).emit('newNotification');
          }
        } catch { /* non bloquant */ }
      }
    } catch (e) {
      console.error('Erreur clôture automatique :', e.message);
    }
  });
}

module.exports = { startAutoClose };
