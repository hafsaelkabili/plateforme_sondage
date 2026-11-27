const db = require('./src/config/db');

(async () => {
  try {
    await db.query("ALTER TABLE polls ADD COLUMN IF NOT EXISTS privacy ENUM('public','private') NOT NULL DEFAULT 'public'");
    console.log('✅ Colonne privacy ajoutée');

    await db.query('ALTER TABLE polls ADD COLUMN IF NOT EXISTS private_key VARCHAR(32) NULL');
    console.log('✅ Colonne private_key ajoutée');

    await db.query('ALTER TABLE polls ADD COLUMN IF NOT EXISTS date_only TINYINT(1) NOT NULL DEFAULT 0');
    console.log('✅ Colonne date_only ajoutée');

    await db.query(`
      CREATE TABLE IF NOT EXISTS notifications (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        message VARCHAR(500) NOT NULL,
        type VARCHAR(30) NOT NULL DEFAULT 'info',
        is_read TINYINT(1) NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `);
    console.log('✅ Table notifications créée');

    console.log('\n🎉 Migration v3 terminée avec succès !');
    process.exit(0);
  } catch (e) {
    console.error('❌ Erreur :', e.message);
    process.exit(1);
  }
})();
