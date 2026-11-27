// Messages explicites pour l'utilisateur, détails techniques uniquement dans la console serveur
const DB_DOWN = ['ECONNREFUSED', 'PROTOCOL_CONNECTION_LOST', 'ER_ACCESS_DENIED_ERROR', 'ER_BAD_DB_ERROR', 'ETIMEDOUT', 'ENOTFOUND', 'ER_CON_COUNT_ERROR'];

module.exports = (err, req, res, next) => {
  console.error(err);

  if (err.type === 'entity.parse.failed')
    return res.status(400).json({ error: 'Requête mal formée (JSON invalide).' });
  if (err.type === 'entity.too.large')
    return res.status(413).json({ error: 'Données trop volumineuses.' });
  if (DB_DOWN.includes(err.code))
    return res.status(503).json({ error: 'Base de données indisponible. Réessayez dans un instant.' });

  const status = err.status || 500;
  const message = err.status ? err.message : 'Erreur interne du serveur.';
  res.status(status).json({ error: message });
};
