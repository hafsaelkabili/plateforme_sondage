-- Migration v3 : sondages public/privé, notifications, date seule
USE poll_platform;

-- Ajouter le type de visibilité du sondage (public ou privé)
ALTER TABLE polls
  ADD COLUMN IF NOT EXISTS privacy ENUM('public','private') NOT NULL DEFAULT 'public' AFTER results_visibility,
  ADD COLUMN IF NOT EXISTS private_key VARCHAR(32) NULL AFTER privacy,
  ADD COLUMN IF NOT EXISTS date_only TINYINT(1) NOT NULL DEFAULT 0 AFTER private_key;

-- Table notifications
CREATE TABLE IF NOT EXISTS notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  message VARCHAR(500) NOT NULL,
  type VARCHAR(30) NOT NULL DEFAULT 'info',
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
