# Modifications apportées

1. **backend/src/services/aiService.js** : réécrit (JSON forcé + extraction tolérante, 3 essais, modèles de secours, erreurs claires 401/402/429/délai, nettoyage du thème, option `avoid` pour régénérer).
2. **backend/src/routes/ai.js** : limite de 10 générations/minute par utilisateur, paramètre `avoid`, nouvelle route `GET /api/ai/status`.
3. **backend/.env.example** : ajout de `AI_FALLBACK_MODELS` et `APP_URL`.
4. **backend/src/routes/admin.js** : statistiques étendues (admins, clôturés, brouillons, IA, votes du jour, top 5), infos supplémentaires sur les sondages, nouvelle route `PATCH /api/admin/polls/:id/close`.
5. **frontend/common.js** (`renderNav`) + **frontend/nav.css** : nouveau menu (marque, liens en pilules, menu « Découvrir », menu utilisateur déroulant, burger mobile). Footer inchangé.
6. **frontend/admin.html, admin.js, admin.css (nouveau)** : page admin en onglets (vue d'ensemble, utilisateurs, sondages), recherche et filtres, clôture manuelle, suppression.
7. **frontend/create.html, create.js** : bouton de génération avec état de chargement, gestion d'erreur, « Régénérer » donne une autre question.
8. **README.md** : routes et section IA mises à jour.

`style.css`, `accueil.css` et toutes les autres pages n'ont pas été modifiés.
