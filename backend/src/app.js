const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const path = require('path');
const rateLimit = require('express-rate-limit');
const errorHandler = require('./middlewares/errorHandler');

const app = express();

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());
app.use(express.json({ limit: '1mb' })); // pour la photo de profil

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, '../../frontend/accueil.html'));
});

app.use(express.static(path.join(__dirname, '../../frontend')));

app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, max: 200 }));

app.use('/api/auth', require('./routes/auth'));
app.use('/api/polls', require('./routes/polls'));
app.use('/api/ai', require('./routes/ai'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api/notifications', require('./routes/notifications'));

app.use('/api', (req, res) => res.status(404).json({ error: 'Route inexistante.' }));
// Pages inexistantes (hors API) -> page 404 du site
app.use((req, res) => res.status(404).sendFile(path.join(__dirname, '../../frontend/404.html')));

app.use(errorHandler);

module.exports = app;