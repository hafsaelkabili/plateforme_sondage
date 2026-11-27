require('dotenv').config();
const http = require('http');
const { Server } = require('socket.io');
const app = require('./app');
const pollSocket = require('./sockets/pollSocket');
const { startAutoClose } = require('./services/closeService');
const db = require('./config/db');

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.set('io', io);
pollSocket(io);
startAutoClose(io);

const PORT = process.env.PORT || 3000;

// Vérifie MySQL avant d'ouvrir le serveur, avec un message clair en cas de problème
db.query('SELECT 1')
  .then(() => server.listen(PORT, () => console.log('Serveur démarré sur http://localhost:' + PORT)))
  .catch((e) => {
    console.error('❌ Connexion à MySQL impossible (' + (e.code || e.message) + ').');
    console.error('   Vérifiez que MySQL est démarré, que database.sql est importé et que le fichier .env est correct.');
    process.exit(1);
  });
