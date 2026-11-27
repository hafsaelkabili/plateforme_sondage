const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const { auth } = require('../middlewares/auth');
const { generatePoll, isConfigured, getModels } = require('../services/aiService');

// Chaque génération coûte de l'argent : 10 par minute et par utilisateur
const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  keyGenerator: (req) => 'user_' + (req.user ? req.user.id : 'anon'),
  message: { error: 'Trop de générations. Patientez une minute avant de réessayer.' }
});

// L'interface sait ainsi si l'IA est disponible (sans jamais exposer la clé)
router.get('/status', auth, (req, res) => {
  res.json({ configured: isConfigured(), model: getModels()[0] });
});

router.post('/generate', auth, aiLimiter, async (req, res, next) => {
  try {
    const theme = typeof req.body.theme === 'string' ? req.body.theme.trim() : '';
    const avoid = typeof req.body.avoid === 'string' ? req.body.avoid.trim() : '';
    const n = Math.min(Math.max(parseInt(req.body.nbOptions) || 4, 2), 8);
    if (theme.length < 3 || theme.length > 200)
      return res.status(400).json({ error: 'Thème requis (3 à 200 caractères).' });
    // Non enregistré : l'utilisateur vérifie / modifie / régénère avant de valider
    res.json(await generatePoll(theme, n, avoid));
  } catch (e) { next(e); }
});

module.exports = router;
