// Usage : npm run make-admin -- email@exemple.com
require('dotenv').config();
const db = require('../config/db');

(async () => {
  const email = process.argv[2];
  if (!email) {
    console.error('Usage : npm run make-admin -- adresse@email.com');
    process.exit(1);
  }
  try {
    const [r] = await db.query("UPDATE users SET role = 'admin' WHERE email = ?", [email]);
    console.log(r.affectedRows ? `✅ ${email} est maintenant administrateur (reconnectez-vous).` : '❌ Aucun utilisateur avec cet e-mail.');
  } catch (e) {
    console.error('Erreur :', e.message);
  }
  process.exit(0);
})();
