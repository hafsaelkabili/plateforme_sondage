# 🌸 Plateforme de vote et de sondage en temps réel

Projet de développement web 2026-2027 : plateforme intelligente de vote et de sondage en ligne en temps réel,
basée sur **Node.js / Express**, **Socket.IO**, **MySQL** et une **IA générative** (OpenRouter).

## Installation

Prérequis : Node.js 18+ et MySQL (ou MariaDB).

```bash
# 1. Base de données
mysql -u root -p < backend/database.sql

# 2. Configuration
cd backend
cp .env.example .env        # puis renseigner DB_PASSWORD, JWT_SECRET et OPENROUTER_API_KEY

# 3. Dépendances et lancement
npm install
npm start                   # http://localhost:3000
```

> Base déjà installée avec l'ancienne version du script ? Exécutez `backend/migration_v2.sql` une seule fois.

### Créer le premier administrateur

1. Inscrivez-vous normalement sur le site.
2. Dans `backend` : `npm run make-admin -- votre@email.com`
3. Reconnectez-vous : le menu affiche « Administration ».

## Fonctionnalités (correspondance avec le cahier des charges)

| Cahier des charges | Où dans le projet |
|---|---|
| 2.1 Inscription, connexion, déconnexion, profil | `register.html`, `login.html`, `profile.html`, `routes/auth.js` |
| 2.1 Rôles admin / utilisateur | `admin.html` (utilisateurs, sondages, statistiques), `routes/admin.js` |
| 2.1 Mots de passe hachés | bcrypt (`routes/auth.js`) |
| 2.2 Création manuelle, propositions, date de clôture | `create.html` |
| 2.2 Consulter, gérer, modifier, publier après validation | `mes-sondages.html` (brouillons, modifier, publier, supprimer) |
| 2.3 Génération par IA (thème, nombre, vérifier / modifier / régénérer) | `create.html` (mode IA), `services/aiService.js` (validation du format et du nombre exact de propositions) |
| 2.4 Participation : un seul vote, sondage ouvert uniquement | `index.html`, `POST /api/polls/:id/vote`, transaction avec verrouillage de la ligne du sondage et contrainte `UNIQUE (poll_id, user_id)` |
| 2.5 Résultats en temps réel, rooms par sondage | `results.html`, `sockets/pollSocket.js` (abonnement à la room avant lecture initiale pour éviter de manquer un vote) |
| 2.6 Clôture automatique côté serveur + notification | `services/closeService.js` (tâche cron toutes les 15 s) |
| 2.7 Total, pourcentages, résultats en direct ou après clôture | `services/pollService.js` (`results_visibility`) |
| 2.8 Gestion des erreurs | `middlewares/errorHandler.js`, messages explicites côté interface |

## Routes de l'API

| Méthode | Route | Accès |
|---|---|---|
| POST | `/api/auth/register`, `/api/auth/login` | public |
| GET / PUT | `/api/auth/me` | connecté |
| GET | `/api/polls`, `/api/polls/:id`, `/api/polls/:id/results` | public (brouillons : auteur / admin) |
| POST | `/api/polls` | connecté (crée un brouillon) |
| GET | `/api/polls/mine` | connecté |
| PUT | `/api/polls/:id` | auteur / admin (sondage sans vote, non clôturé) |
| PATCH | `/api/polls/:id/publish` | auteur / admin |
| DELETE | `/api/polls/:id` | auteur / admin |
| POST | `/api/polls/:id/vote` | connecté |
| POST | `/api/ai/generate` | connecté (10 générations / minute) |
| GET | `/api/ai/status` | connecté (IA configurée ou non) |
| GET / PATCH / DELETE | `/api/admin/...` (stats, users, polls, `PATCH /polls/:id/close`) | administrateur (rôle relu en base) |

Événements Socket.IO : `joinPoll`, `leavePoll`, `resultsUpdated`, `pollClosed`, `pollStatusChanged`, `errorMessage`.

## Sécurité

- Mots de passe hachés (bcrypt), authentification JWT (2 h), limitation du nombre de requêtes sur `/api/auth`.
- La clé API de l'IA reste côté serveur (`.env`), jamais dans le frontend.
- Un brouillon n'est visible que par son auteur et les administrateurs, y compris via Socket.IO.
- Résultats masqués côté serveur tant que le sondage est ouvert quand il est en mode « après la clôture ».
- Vérification de l'état du sondage et insertion du vote dans une même transaction MySQL (`SELECT ... FOR UPDATE`) pour éviter un vote accepté pendant la clôture.
- La clôture automatique ne notifie la room qu'après confirmation de la mise à jour du statut.
- Messages d'erreur explicites, sans détails techniques (ceux-ci restent dans la console du serveur).
- Un administrateur dont le rôle est retiré perd l'accès immédiatement aux routes `/api/admin`.

## Intégration de l'IA (OpenRouter)

- Variables `.env` : `OPENROUTER_API_KEY`, `AI_MODEL`, `AI_FALLBACK_MODELS` (facultatif), `APP_URL` (facultatif).
- Sortie JSON demandée au modèle, extraction tolérante, 3 essais si la réponse est invalide, modèles de secours.
- Erreurs explicites : clé refusée, crédits insuffisants, quota atteint, délai dépassé.
- Le thème est nettoyé avant d'être envoyé (protection contre l'injection de prompt) ; « Régénérer » demande une question différente.
