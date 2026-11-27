const db = require('../config/db');

async function createPoll({ question, options, endTime, userId, mode = 'manual', resultsVisibility = 'live', privacy = 'public', privateKey = null, dateOnly = false }) {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const [r] = await conn.query(
      'INSERT INTO polls (question, created_by, creation_mode, end_time, status, results_visibility, privacy, private_key, date_only) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [question, userId, mode, endTime, 'draft', resultsVisibility, privacy, privateKey, dateOnly ? 1 : 0]
    );
    for (const opt of options) {
      await conn.query('INSERT INTO poll_options (poll_id, option_text) VALUES (?, ?)', [r.insertId, opt]);
    }
    await conn.commit();
    return r.insertId;
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}

// Modification (sondage sans vote, non clôturé) : on remplace les propositions
async function updatePoll(pollId, { question, options, endTime, resultsVisibility, privacy = 'public', privateKey = null, dateOnly = false }) {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query(
      'UPDATE polls SET question = ?, end_time = ?, results_visibility = ?, privacy = ?, private_key = ?, date_only = ? WHERE id = ?',
      [question, endTime, resultsVisibility, privacy, privateKey, dateOnly ? 1 : 0, pollId]
    );
    await conn.query('DELETE FROM poll_options WHERE poll_id = ?', [pollId]);
    for (const opt of options) {
      await conn.query('INSERT INTO poll_options (poll_id, option_text) VALUES (?, ?)', [pollId, opt]);
    }
    await conn.commit();
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}

// Calcul brut des statistiques à partir des votes enregistrés dans MySQL
async function getResults(pollId) {
  const [rows] = await db.query(
    `SELECT o.id, o.option_text, COUNT(v.id) AS votes
     FROM poll_options o LEFT JOIN votes v ON v.option_id = o.id
     WHERE o.poll_id = ? GROUP BY o.id, o.option_text ORDER BY o.id`, [pollId]);
  const total = rows.reduce((s, r) => s + r.votes, 0);
  return {
    pollId: Number(pollId),
    total,
    options: rows.map(r => ({
      id: r.id,
      text: r.option_text,
      votes: r.votes,
      percent: total ? Math.round((r.votes / total) * 1000) / 10 : 0
    }))
  };
}

// Résultats tels qu'on a le droit de les montrer (règle de visibilité du sondage)
//  - brouillon / inexistant : 404
//  - mode "after_close" tant que le sondage est ouvert : chiffres masqués
async function getPublicResults(pollId) {
  const [p] = await db.query('SELECT status, results_visibility FROM polls WHERE id = ?', [pollId]);
  if (!p[0] || p[0].status === 'draft')
    throw Object.assign(new Error('Sondage introuvable ou non publié.'), { status: 404 });

  if (p[0].results_visibility === 'after_close' && p[0].status === 'published') {
    const [opts] = await db.query('SELECT id, option_text FROM poll_options WHERE poll_id = ? ORDER BY id', [pollId]);
    return {
      pollId: Number(pollId),
      hidden: true,
      options: opts.map(o => ({ id: o.id, text: o.option_text }))
    };
  }
  return getResults(pollId);
}

module.exports = { createPoll, updatePoll, getResults, getPublicResults };
