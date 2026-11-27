const jwt = require('jsonwebtoken');
const { getPublicResults } = require('../services/pollService');

module.exports = (io) => {
  // Les visiteurs peuvent se connecter (lecture seule), le token est facultatif
  io.use((socket, next) => {
    socket.user = null;
    const token = socket.handshake.auth && socket.handshake.auth.token;
    if (token) {
      try { socket.user = jwt.verify(token, process.env.JWT_SECRET); } catch { /* visiteur */ }
    }
    next();
  });

  io.on('connection', (socket) => {
    // Rejoindre une room personnelle pour les notifications
    if (socket.user) {
      socket.join('user_' + socket.user.id);
    }

    // Une "room" par sondage : seuls les clients concernés reçoivent les mises à jour
    socket.on('joinPoll', async (pollId) => {
      try {
        const id = Number(pollId);
        if (!Number.isInteger(id)) throw Object.assign(new Error('Sondage invalide.'), { status: 404 });
        // Rejoindre la room avant de lire les résultats évite de manquer
        // un vote qui arriverait pendant le chargement initial.
        const room = 'poll_' + id;
        await socket.join(room);
        try {
          const results = await getPublicResults(id); // refuse brouillons / sondages inexistants
          socket.emit('resultsUpdated', results);
        } catch (e) {
          await socket.leave(room);
          throw e;
        }
      } catch (e) {
        socket.emit('errorMessage', e.status === 404 ? e.message : 'Impossible de charger les résultats.');
      }
    });
    socket.on('leavePoll', (pollId) => socket.leave('poll_' + Number(pollId)));
  });
};
