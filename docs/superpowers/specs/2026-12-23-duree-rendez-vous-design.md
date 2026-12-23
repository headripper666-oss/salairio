# Durée des rendez-vous et fiabilité (étape 1 de l'agenda commun)

État : **validé par Renaud le 23 décembre 2026**, avec la demande de corriger les bugs et de soigner l'ergonomie.

## But
Salairio ne connaît que l'heure de début d'un rendez-vous. Sans durée, impossible de savoir quand la personne est indisponible, donc de placer sport et ménage. C'est la première brique de l'agenda commun à Salairio, MuscuFlow et TaskFlow.

**Hors périmètre :** la vue agenda, la liste des conflits, MuscuFlow, TaskFlow, le calcul du salaire.

**Ce serait raté si** un rendez-vous existant était perdu ou modifié, si la saisie devenait plus longue, ou si le thème changeait.

## Solutions étudiées
- **Durée facultative dans le rendez-vous : choisie par Renaud.** `durationMinutes` absent = « Je ne sais pas ». Rien à convertir dans les données existantes.
- Heure de fin enregistrée : à recalculer à chaque changement d'heure de début.
- Durée obligatoire : bloque la saisie quand on ne sait pas.

## Règle d'indisponibilité
| Durée | Créneau bloqué |
|---|---|
| Connue | 45 min avant le début, jusqu'à 45 min après la fin |
| Inconnue | 45 min avant le début, jusqu'à 1 h 45 après le début |
| Pas d'heure | rien |

## Ce qu'on voit
- **Un seul formulaire**, le même dans la page Rendez-vous et dans la fiche du jour (il y en avait trois, avec des champs différents).
- Durée en un appui : Je ne sais pas, 30 min, 45 min, 1 h, 1 h 30, 2 h, Autre. « Autre » demande l'heure de fin.
- Sous la durée, le créneau bloqué s'affiche en clair.
- Modifier un rendez-vous ouvre le formulaire à sa place dans la liste. Supprimer demande un second appui.
- Pendant la saisie d'un rendez-vous dans la fiche du jour, les boutons de la fiche disparaissent : un seul « Enregistrer » à la fois.

## Bugs corrigés en même temps
Rendez-vous : données écrasées en passant d'une modification à l'autre ; rappel et lien Google perdus depuis la fiche du jour ; saisie perdue avec le bouton du bas ; rappel propre au rendez-vous jamais envoyé.
Rappels (rendez-vous et quotidiens) : ceux des autres mois annulés en changeant de mois ; heure du rappel quotidien fausse au chargement.
Divers : « aujourd'hui » en heure UTC ; bouton Retour ; glissement dans la fiche qui change de mois ; statistiques annuelles en retard ; montants réels effacés.

## Vérifications
Tests automatiques des règles pures, puis parcours complet dans le navigateur avec une fausse base (jamais le vrai compte), en clair et en sombre, sur mobile et sur ordinateur.
