const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../config/db');
const { auth } = require('../middlewares/auth');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const USER_FIELDS = 'id, username, first_name, last_name, email, role, avatar, created_at';

router.post('/register', async (req, res, next) => {
  try {
    const first = typeof req.body.first_name === 'string' ? req.body.first_name.trim() : '';
    const last = typeof req.body.last_name === 'string' ? req.body.last_name.trim() : '';
    const { email, password } = req.body;
    if (!first || !last || first.length > 24 || last.length > 24)
      return res.status(400).json({ error: 'Prénom et nom requis (24 caractères maximum chacun).' });
    if (typeof email !== 'string' || email.length > 100 || !EMAIL_RE.test(email.trim()))
      return res.status(400).json({ error: 'Adresse e-mail invalide.' });
    if (typeof password !== 'string' || password.length < 6 || password.length > 72)
      return res.status(400).json({ error: 'Mot de passe : entre 6 et 72 caractères.' });

    const hash = await bcrypt.hash(password, 10);
    await db.query(
      'INSERT INTO users (username, first_name, last_name, email, password) VALUES (?, ?, ?, ?, ?)',
      [`${first} ${last}`, first, last, email.trim(), hash]);
    res.status(201).json({ message: 'Inscription réussie.' });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Email déjà utilisé.' });
    next(e);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body;
    if (typeof email !== 'string' || typeof password !== 'string')
      return res.status(400).json({ error: 'E-mail et mot de passe requis.' });
    const [rows] = await db.query('SELECT * FROM users WHERE email = ?', [email.trim()]);
    const user = rows[0];
    if (!user || !(await bcrypt.compare(password, user.password)))
      return res.status(401).json({ error: 'Email ou mot de passe incorrect.' });

    const token = jwt.sign(
      { id: user.id, role: user.role, username: user.username },
      process.env.JWT_SECRET,
      { expiresIn: '2h' }
    );
    res.json({
      token,
      user: {
        id: user.id, username: user.username, first_name: user.first_name,
        last_name: user.last_name, role: user.role, avatar: user.avatar
      }
    });
  } catch (e) { next(e); }
});

router.get('/me', auth, async (req, res, next) => {
  try {
    const [rows] = await db.query(`SELECT ${USER_FIELDS} FROM users WHERE id = ?`, [req.user.id]);
    res.json(rows[0]);
  } catch (e) { next(e); }
});

router.put('/me', auth, async (req, res, next) => {
  try {
    const first = typeof req.body.first_name === 'string' ? req.body.first_name.trim() : '';
    const last = typeof req.body.last_name === 'string' ? req.body.last_name.trim() : '';
    if (!first || !last || first.length > 24 || last.length > 24)
      return res.status(400).json({ error: 'Prénom et nom requis (24 caractères maximum chacun).' });

    const fields = ['username = ?', 'first_name = ?', 'last_name = ?'];
    const values = [`${first} ${last}`, first, last];

    if (req.body.avatar === null) {
      fields.push('avatar = NULL');                       // supprimer la photo
    } else if (typeof req.body.avatar === 'string') {
      const ok = /^data:image\/(png|jpeg|webp);base64,/.test(req.body.avatar);
      if (!ok || req.body.avatar.length > 400000)
        return res.status(400).json({ error: 'Image invalide ou trop lourde.' });
      fields.push('avatar = ?');
      values.push(req.body.avatar);
    }

    await db.query(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`, [...values, req.user.id]);
    const [rows] = await db.query(`SELECT ${USER_FIELDS} FROM users WHERE id = ?`, [req.user.id]);
    res.json(rows[0]);
  } catch (e) { next(e); }
});

module.exports = router;