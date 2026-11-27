-- À exécuter UNE SEULE FOIS sur une base créée avec l'ancien database.sql.
-- Si MySQL répond "Duplicate column name", la colonne existe déjà : passez à la ligne suivante.
USE poll_platform;

ALTER TABLE users ADD COLUMN first_name VARCHAR(50) NULL AFTER username;
ALTER TABLE users ADD COLUMN last_name VARCHAR(50) NULL AFTER first_name;
ALTER TABLE users ADD COLUMN avatar MEDIUMTEXT NULL;
ALTER TABLE polls ADD COLUMN results_visibility ENUM('live','after_close') NOT NULL DEFAULT 'live';
